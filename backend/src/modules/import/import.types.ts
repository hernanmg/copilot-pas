export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface ImportResult {
  total: number;
  succeeded: number;
  updated: number;
  failed: number;
  errors: ImportRowError[];
}
