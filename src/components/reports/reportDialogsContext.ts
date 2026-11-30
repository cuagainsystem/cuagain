import { createContext, useContext } from 'react';
import type { ReportType } from '../../types/report';

export type ReportDialogs = {
  /** Opens one report's details in a dialog over the current page. */
  openReport: (reportId: string) => void;
  /** Opens the report form in a dialog. Pass a type to start on lost or found. */
  openNewReport: (type?: ReportType) => void;
  /** Goes up whenever a report is created or deleted, so lists know to load again. */
  version: number;
};

export const ReportDialogsContext = createContext<ReportDialogs | null>(null);

/** Null outside the student portal, where pages fall back to normal links. */
export function useReportDialogs(): ReportDialogs | null {
  return useContext(ReportDialogsContext);
}
