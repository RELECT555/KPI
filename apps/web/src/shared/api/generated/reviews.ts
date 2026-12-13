import { baseApi as api } from '../baseApi';
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    reviewsList: build.query<ReviewsListApiResponse, ReviewsListApiArg>({
      query: (queryArg) => ({ url: `/periods/${queryArg.periodId}/reviews` }),
    }),
    reviewsMine: build.query<ReviewsMineApiResponse, ReviewsMineApiArg>({
      query: (queryArg) => ({
        url: `/periods/${queryArg.periodId}/reviews/me`,
      }),
    }),
    reviewsGet: build.query<ReviewsGetApiResponse, ReviewsGetApiArg>({
      query: (queryArg) => ({ url: `/reviews/${queryArg.id}` }),
    }),
    reviewsSelfSave: build.mutation<
      ReviewsSelfSaveApiResponse,
      ReviewsSelfSaveApiArg
    >({
      query: (queryArg) => ({
        url: `/reviews/${queryArg.id}/self`,
        method: 'PATCH',
        body: queryArg.reviewSelfSaveBodyInput,
      }),
    }),
    reviewsSelfSubmit: build.mutation<
      ReviewsSelfSubmitApiResponse,
      ReviewsSelfSubmitApiArg
    >({
      query: (queryArg) => ({
        url: `/reviews/${queryArg.id}/self/submit`,
        method: 'POST',
        body: queryArg.reviewVersionBodyInput,
      }),
    }),
    reviewsScoresSave: build.mutation<
      ReviewsScoresSaveApiResponse,
      ReviewsScoresSaveApiArg
    >({
      query: (queryArg) => ({
        url: `/reviews/${queryArg.id}/scores`,
        method: 'PATCH',
        body: queryArg.reviewScoresBodyInput,
      }),
    }),
    reviewsMetricsSet: build.mutation<
      ReviewsMetricsSetApiResponse,
      ReviewsMetricsSetApiArg
    >({
      query: (queryArg) => ({
        url: `/reviews/${queryArg.id}/metrics`,
        method: 'PUT',
        body: queryArg.body,
      }),
    }),
    reviewsFinish: build.mutation<
      ReviewsFinishApiResponse,
      ReviewsFinishApiArg
    >({
      query: (queryArg) => ({
        url: `/reviews/${queryArg.id}/finish`,
        method: 'POST',
        body: queryArg.reviewVersionBodyInput,
      }),
    }),
    reviewsReturn: build.mutation<
      ReviewsReturnApiResponse,
      ReviewsReturnApiArg
    >({
      query: (queryArg) => ({
        url: `/reviews/${queryArg.id}/return`,
        method: 'POST',
        body: queryArg.reviewReturnBodyInput,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as reviewsApi };
export type ReviewsListApiResponse =
  /** status 200 Default Response */ TeamMemberList;
export type ReviewsListApiArg = {
  periodId: string;
};
export type ReviewsMineApiResponse =
  /** status 200 Default Response */ OwnReview;
export type ReviewsMineApiArg = {
  periodId: string;
};
export type ReviewsGetApiResponse = /** status 200 Default Response */ Review;
export type ReviewsGetApiArg = {
  id: string;
};
export type ReviewsSelfSaveApiResponse =
  /** status 200 Default Response */ OwnReview;
export type ReviewsSelfSaveApiArg = {
  id: string;
  reviewSelfSaveBodyInput: ReviewSelfSaveBodyInput;
};
export type ReviewsSelfSubmitApiResponse =
  /** status 200 Default Response */ OwnReview;
export type ReviewsSelfSubmitApiArg = {
  id: string;
  reviewVersionBodyInput: ReviewVersionBodyInput;
};
export type ReviewsScoresSaveApiResponse =
  /** status 200 Default Response */ ManagerReview;
export type ReviewsScoresSaveApiArg = {
  id: string;
  reviewScoresBodyInput: ReviewScoresBodyInput;
};
export type ReviewsMetricsSetApiResponse =
  /** status 200 Default Response */ ManagerReview;
export type ReviewsMetricsSetApiArg = {
  id: string;
  body: {
    version: number;
    metricIds: string[];
    confirmReset?: boolean;
  };
};
export type ReviewsFinishApiResponse =
  /** status 200 Default Response */ ManagerReview;
export type ReviewsFinishApiArg = {
  id: string;
  reviewVersionBodyInput: ReviewVersionBodyInput;
};
export type ReviewsReturnApiResponse =
  /** status 200 Default Response */ ManagerReview;
export type ReviewsReturnApiArg = {
  id: string;
  reviewReturnBodyInput: ReviewReturnBodyInput;
};
export type TeamMember = {
  reviewId: string;
  employeeId: string;
  displayName: string;
  jobTitle: {
    id: string;
    name: string;
  };
  status: 'draft' | 'submitted' | 'reviewed';
  returned: boolean;
  scored: number;
  total: number;
  percent: number | null;
};
export type TeamMemberList = TeamMember[];
export type OwnReviewItem = {
  id: string;
  title: string | null;
  projectId: string | null;
  weightId: string | null;
  weight: number | null;
  addedBy: 'employee' | 'manager';
  selfScore: number | null;
};
export type OwnFixedCriterion = {
  id: string;
  title: string;
  description: string;
  kind: 'fixed';
  weight: number;
  projectName: string | null;
  item: OwnReviewItem;
};
export type OwnManualCriterion = {
  id: string;
  title: string;
  description: string;
  kind: 'manual';
  source: 'free' | 'projects';
  items: OwnReviewItem[];
};
export type OwnReview = {
  id: string;
  periodId: string;
  status: 'draft' | 'submitted' | 'reviewed';
  periodStatus: 'active' | 'published';
  version: number;
  returnReason: string | null;
  selfComment: string;
  metrics: {
    id: string;
    title: string;
    description: string;
    criteria: (OwnFixedCriterion | OwnManualCriterion)[];
  }[];
};
export type ManagerReviewItem = {
  id: string;
  criterionId: string;
  criterionTitle: string;
  kind: 'fixed' | 'manual';
  title: string;
  projectId: string | null;
  projectName: string | null;
  weightId: string | null;
  weight: number;
  addedBy: 'employee' | 'manager';
  selfScore: number | null;
  managerScore: number | null;
};
export type ManagerReview = {
  id: string;
  periodId: string;
  employeeId: string;
  employee: {
    id: string;
    displayName: string;
    jobTitle: {
      id: string;
      name: string;
    };
    version: number;
  };
  status: 'draft' | 'submitted' | 'reviewed';
  version: number;
  periodStatus: 'active' | 'published';
  metricsEditable: boolean;
  selfComment: string;
  managerComment: string;
  returnComment: string | null;
  metrics: {
    id: string;
    title: string;
    container: {
      criterionId: string;
      source: 'free' | 'projects';
    } | null;
    items: ManagerReviewItem[];
  }[];
  percent: number | null;
};
export type Review = ManagerReview | OwnReview;
export type ReviewSelfSaveBodyInput = {
  version: number;
  selfComment?: string;
  items: {
    id: string;
    criterionId: string;
    title?: string | null;
    projectId?: string | null;
    weightId?: string | null;
    selfScore?: number | null;
  }[];
};
export type ReviewVersionBodyInput = {
  version: number;
};
export type ReviewScoresBodyInput = {
  version: number;
  managerComment?: string;
  scores: {
    itemId: string;
    score: number | null;
  }[];
  positions?: {
    id: string;
    criterionId: string;
    title?: string | null;
    projectId?: string | null;
    weightId?: string | null;
  }[];
};
export type ReviewReturnBodyInput = {
  version: number;
  reason: string;
};
export const {
  useReviewsListQuery,
  useReviewsMineQuery,
  useReviewsGetQuery,
  useReviewsSelfSaveMutation,
  useReviewsSelfSubmitMutation,
  useReviewsScoresSaveMutation,
  useReviewsMetricsSetMutation,
  useReviewsFinishMutation,
  useReviewsReturnMutation,
} = injectedRtkApi;
