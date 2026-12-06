import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    resultsMe: build.query<ResultsMeApiResponse, ResultsMeApiArg>({
      query: (queryArg) => ({
        url: `/periods/${queryArg.periodId}/results/me`,
      }),
    }),
    resultsTeam: build.query<ResultsTeamApiResponse, ResultsTeamApiArg>({
      query: (queryArg) => ({ url: `/periods/${queryArg.periodId}/results` }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as resultsApi };
export type ResultsMeApiResponse = /** status 200 Default Response */ MyResult;
export type ResultsMeApiArg = {
  periodId: string;
};
export type ResultsTeamApiResponse =
  /** status 200 Default Response */ TeamResult;
export type ResultsTeamApiArg = {
  periodId: string;
};
export type PendingResult = {
  published: boolean;
  reviewStatus: 'draft' | 'submitted' | 'reviewed';
};
export type MetricResult = {
  metricId: string;
  title: string;
  score: number;
  weightPercent: number;
  contribution: number;
};
export type ResultItem = {
  criterionId: string;
  metricId: string;
  criterionTitle: string;
  kind: 'fixed' | 'manual';
  title: string | null;
  projectName: string | null;
  size: ('S' | 'M' | 'L') | null;
  weight: number;
  selfScore: number | null;
  managerScore: number;
};
export type PublishedResult = {
  published: true;
  periodId: string;
  total: number;
  formulaVersion: string;
  perMetric: MetricResult[];
  items: ResultItem[];
  selfComment: string;
  managerComment: string;
  publishedAt: string;
};
export type MyResult = PendingResult | PublishedResult;
export type TeamResultMember = {
  reviewId: string;
  employeeId: string;
  displayName: string;
  jobTitle: {
    id: string;
    name: string;
  };
  status: 'draft' | 'submitted' | 'reviewed';
  percent: number | null;
};
export type TeamResult = {
  periodId: string;
  status: 'active' | 'published';
  formulaVersion: string;
  publishedAt: string | null;
  members: TeamResultMember[];
};
export const { useResultsMeQuery, useResultsTeamQuery } = injectedRtkApi;
