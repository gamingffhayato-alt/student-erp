export interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiSuccessResponse<T, TMeta = PaginationMeta> {
  success: true;
  data: T;
  meta?: TMeta;
}

export interface ApiFailureResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, string[] | undefined> | unknown;
  };
}
