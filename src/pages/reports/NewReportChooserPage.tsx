import { ReportChoiceCards } from '../../components/reports/ReportChoiceCards';
import { PageHeading } from '../../components/shell/PageHeading';
import styles from './NewReportChooserPage.module.css';

export function NewReportChooserPage() {
  return (
    <div className={styles.page}>
      <PageHeading title="Submit a report" lead="Choose what happened, then share enough detail for the campus to identify the item." />
      <ReportChoiceCards />
    </div>
  );
}
