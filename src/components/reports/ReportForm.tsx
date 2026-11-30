import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CalendarDays, MapPin, Save, Send, Type } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '../common/Button';
import { ButtonLink } from '../common/ButtonLink';
import { EmptyState } from '../common/EmptyState';
import { FormNotice } from '../common/FormNotice';
import { PageLoader } from '../common/PageLoader';
import { ReportTypeBadge } from '../common/ReportTypeBadge';
import { CheckboxField } from '../forms/CheckboxField';
import { SelectField } from '../forms/SelectField';
import { TextAreaField } from '../forms/TextAreaField';
import { TextField } from '../forms/TextField';
import { PhotoPicker } from './PhotoPicker';
import { useResource } from '../../hooks/useResource';
import { deleteReportPhoto, uploadReportPhotos } from '../../services/imageService';
import { listCampusLocations, splitLocation } from '../../services/campusService';
import { indexReport, matchingEnabled } from '../../services/matchService';
import { createReport, updateReport } from '../../services/reportService';
import { OTHER_PLACE, type CampusLocation } from '../../types/campus';
import type { CategorySlug } from '../../types/category';
import type { ReportDetail, ReportType } from '../../types/report';
import { CATEGORY_SLUGS, ITEM_CATEGORIES } from '../../utils/categories';
import { REPORT_LIMITS, reportSchema, todayIso, type ReportFormValues } from '../../utils/reportSchemas';
import { reportRoutes, ROUTES } from '../../utils/routes';
import styles from './ReportForm.module.css';

const CATEGORY_OPTIONS = CATEGORY_SLUGS.map((slug) => ({ value: slug, label: ITEM_CATEGORIES[slug].label }));

const COPY: Record<
  ReportType,
  { title: string; lead: string; location: string; date: string; characteristicsHint: string; photoHint: string }
> = {
  lost: {
    title: 'Report a lost item',
    lead: 'Describe what you lost so that anyone who finds it can recognise it.',
    location: 'Last known location',
    date: 'Date lost',
    characteristicsHint: 'Colour, brand, stickers, scratches, a case, anything that sets it apart.',
    photoHint: 'A photo of the item, or of one like it, helps a lot. Do not show private information.',
  },
  found: {
    title: 'Report a found item',
    lead: 'Describe what you found. Keep one or two details to yourself, so the real owner can prove the item is theirs.',
    location: 'Where did you find it?',
    date: 'Date found',
    characteristicsHint: 'Mention general marks only. Do not share what is inside, or numbers on cards.',
    photoHint: 'Add a photo only if it is safe to publish: no names, ID numbers or private details visible.',
  },
};

export type ReportFormProps = {
  type: ReportType;
  userId: string;
  /** Present when editing an existing report. */
  initial?: ReportDetail;
  /** `page` is the full screen with its own heading. `dialog` is just the form, for use inside a dialog. */
  mode?: 'page' | 'dialog';
  /** Called once the report is saved. `notice` is set when the report saved but its photos did not. */
  onSaved: (reportId: string, notice?: string) => void;
  /** Called by the Cancel button when the form is in a dialog. */
  onCancel?: () => void;
  /** Lets a dialog refuse to close while a save is running. */
  onBusyChange?: (busy: boolean) => void;
};

function ReportForm({ type, userId, initial, places, mode = 'page', onSaved, onCancel, onBusyChange }: ReportFormProps & { places: CampusLocation[] }) {
  const inDialog = mode === 'dialog';
  const copy = COPY[type];
  const isEdit = Boolean(initial);

  const [formError, setFormError] = useState<string | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ReportFormValues>({
    resolver: zodResolver(reportSchema),
    defaultValues: {
      title: initial?.title ?? '',
      categorySlug: initial?.categorySlug ?? '',
      description: initial?.description ?? '',
      identifyingCharacteristics: initial?.identifyingCharacteristics ?? '',
      campusLocation: initial ? (initial.campusLocation ?? OTHER_PLACE) : '',
      location: initial ? splitLocation(initial.location, places.find((place) => place.slug === initial.campusLocation)?.name ?? null) : '',
      occurredOn: initial?.occurredOn ?? '',
      handedToOffice: initial?.handedToOffice ?? false,
    },
  });

  useEffect(() => {
    onBusyChange?.(isSubmitting);
  }, [isSubmitting, onBusyChange]);

  // A long form can hide the error below the fold, so bring a save error into view.
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (formError) errorRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [formError]);

  const chosenPlace = useWatch({ control, name: 'campusLocation' });
  const selectedSlug = useWatch({ control, name: 'categorySlug' }) as CategorySlug | '';
  const selectedCategory = selectedSlug ? ITEM_CATEGORIES[selectedSlug] : undefined;

  function toggleRemoved(photoId: string) {
    setRemovedIds((ids) => (ids.includes(photoId) ? ids.filter((id) => id !== photoId) : [...ids, photoId]));
  }

  async function onSubmit(values: ReportFormValues) {
    setFormError(null);

    let reportId: string;

    if (initial) {
      const saved = await updateReport(initial.id, type, values);
      if (!saved.ok) {
        setFormError(saved.message);
        return;
      }
      reportId = initial.id;

      for (const photoId of removedIds) {
        const photo = initial.photos.find((candidate) => candidate.id === photoId);
        if (photo) await deleteReportPhoto(photo);
      }
    } else {
      const created = await createReport(userId, type, values);
      if (!created.ok) {
        setFormError(created.message);
        return;
      }
      reportId = created.data;
    }

    let notice: string | undefined;

    if (newFiles.length > 0) {
      const hasPrimary = (initial?.photos ?? []).some((photo) => photo.isPrimary && !removedIds.includes(photo.id));
      const uploaded = await uploadReportPhotos(userId, reportId, newFiles, hasPrimary);

      if (!uploaded.ok) {
        notice = 'Your report was saved, but the photos could not be uploaded. You can add them by editing the report.';
      } else if (uploaded.data.problems.length > 0) {
        notice = `Your report was saved, but some photos were not added. ${uploaded.data.problems.join(' ')}`;
      }
    }

    // Prepares the report for matching. A failure here never affects the saved report.
    if (matchingEnabled) void indexReport(reportId);

    onSaved(reportId, notice);
  }

  const form = (
    <>
      {inDialog ? <p className={styles.lead}>{copy.lead}</p> : null}
      <p className={styles.requiredNote}>
        Fields marked <span aria-hidden="true">*</span>
        <span className="visually-hidden">with an asterisk</span> are required. The rest are optional.
      </p>

      <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
        <div ref={errorRef}>{formError ? <FormNotice tone="error">{formError}</FormNotice> : null}</div>

        <section className={styles.section} aria-labelledby="about-heading">
          <h2 id="about-heading" className={styles.sectionTitle}>
            The item
          </h2>

          <TextField
            label="Item name"
            icon={Type}
            placeholder="For example: Black umbrella with a wooden handle"
            required
            maxLength={REPORT_LIMITS.title.max}
            error={errors.title?.message}
            {...register('title')}
          />

          <SelectField
            label="Category"
            placeholder="Choose a category"
            options={CATEGORY_OPTIONS}
            required
            hint={selectedCategory ? `For example: ${selectedCategory.examples}.` : undefined}
            error={errors.categorySlug?.message}
            {...register('categorySlug')}
          />

          {selectedCategory?.restrictsPublicImage ? (
            <FormNotice tone="info" title="Extra privacy for IDs and cards">
              Photos in this category are never shown to other users. Only you and the lost and found office can see them. Do
              not type ID or card numbers in the description.
            </FormNotice>
          ) : null}

          <TextAreaField
            label="Description"
            rows={5}
            required
            maxLength={REPORT_LIMITS.description.max}
            error={errors.description?.message}
            {...register('description')}
          />

          <TextAreaField
            label="Identifying characteristics"
            rows={3}
            maxLength={REPORT_LIMITS.identifying.max}
            hint={copy.characteristicsHint}
            error={errors.identifyingCharacteristics?.message}
            {...register('identifyingCharacteristics')}
          />
        </section>

        <section className={styles.section} aria-labelledby="where-heading">
          <h2 id="where-heading" className={styles.sectionTitle}>
            Where and when
          </h2>

          <div className={styles.pair}>
            <SelectField
              label={copy.location}
              placeholder="Choose a place on campus"
              required
              options={[...places.map((place) => ({ value: place.slug, label: place.name })), { value: OTHER_PLACE, label: 'Somewhere else' }]}
              error={errors.campusLocation?.message}
              {...register('campusLocation')}
            />
            <TextField
              label={copy.date}
              type="date"
              icon={CalendarDays}
              required
              max={todayIso()}
              error={errors.occurredOn?.message}
              {...register('occurredOn')}
            />
          </div>

          <TextField
            label={chosenPlace === OTHER_PLACE ? 'Describe the place' : 'Exact spot (optional)'}
            icon={MapPin}
            placeholder={chosenPlace === OTHER_PLACE ? 'For example: jeepney stop outside the main gate' : 'For example: second floor, near the printers'}
            required={chosenPlace === OTHER_PLACE}
            maxLength={REPORT_LIMITS.spot.max}
            error={errors.location?.message}
            {...register('location')}
          />

          {type === 'found' ? (
            <CheckboxField
              label="I have already handed this item to the designated lost and found office."
              {...register('handedToOffice')}
            />
          ) : null}
        </section>

        <section className={styles.section} aria-labelledby="photos-heading">
          <h2 id="photos-heading" className={styles.sectionTitle}>
            Photos
          </h2>

          {photoProblem ? <FormNotice tone="warning">{photoProblem}</FormNotice> : null}

          <PhotoPicker
            existing={initial?.photos}
            removedIds={removedIds}
            onToggleRemoved={toggleRemoved}
            files={newFiles}
            onFilesChange={setNewFiles}
            onProblem={setPhotoProblem}
            hint={copy.photoHint}
            disabled={isSubmitting}
          />
        </section>

        <div className={inDialog ? `${styles.actions} ${styles.actionsSticky}` : styles.actions}>
          <Button type="submit" leadingIcon={isEdit ? Save : Send} loading={isSubmitting}>
            {isEdit ? 'Save changes' : inDialog ? 'Publish report' : 'Submit report'}
          </Button>
          {inDialog ? (
            <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
              Cancel
            </Button>
          ) : (
            <ButtonLink to={initial ? reportRoutes.detail(initial.id) : ROUTES.reports} variant="ghost">
              Cancel
            </ButtonLink>
          )}
        </div>
      </form>
    </>
  );

  if (inDialog) return form;

  return (
    <div className={`container ${styles.page}`}>
      <div className={styles.back}>
        <ButtonLink
          to={initial ? reportRoutes.detail(initial.id) : ROUTES.reports}
          variant="ghost"
          size="sm"
          leadingIcon={ArrowLeft}
        >
          {initial ? 'Back to report' : 'Back to browse'}
        </ButtonLink>
      </div>

      <header className={styles.header}>
        <ReportTypeBadge type={type} />
        <h1 className={styles.title}>{isEdit ? `Edit your ${type} report` : copy.title}</h1>
        <p className={styles.lead}>{copy.lead}</p>
      </header>

      {form}
    </div>
  );
}

/** Loads the campus places first, so the form can start with them in place. */
export function ReportFormLoader(props: ReportFormProps) {
  const { result, reload } = useResource(listCampusLocations);
  const pad = props.mode === 'dialog' ? { paddingBlock: 'var(--space-5)' } : { paddingBlock: 'var(--space-8)' };
  if (result === null) return <PageLoader label="Loading the form" />;
  if (!result.ok) {
    return (
      <div className={props.mode === 'dialog' ? undefined : 'container'} style={pad}>
        <EmptyState tone="error" title="We could not load the form" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      </div>
    );
  }
  return <ReportForm {...props} places={result.data} />;
}
