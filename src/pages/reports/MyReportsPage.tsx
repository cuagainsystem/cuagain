import { ReportListView } from '../../components/reports/ReportListView';

export function MyReportsPage() {
  return (
    <ReportListView
      mine
      title="My submissions"
      lead="Reports and claim requests connected to your account. Open a report to edit it while it is still open."
      emptyTitle="You have not reported anything yet"
      emptyText="Lost something, or found something that is not yours? Report it and we will help it find its way back."
    />
  );
}
