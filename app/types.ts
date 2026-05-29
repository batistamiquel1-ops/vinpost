export type PostingStatus =
  | "Not posted"
  | "Needs photos"
  | "Needs review"
  | "Ready to post"
  | "Posted to personal page"
  | "Posted to business page"
  | "Posted to both";

export type Vehicle = {
  id: string;
  year: string;
  make: string;
  model: string;
  trim: string;
  mileage: string;
  price: string;
  vin: string;
  stockNumber: string;
  exteriorColor: string;
  interiorColor: string;
  engine: string;
  transmission: string;
  drivetrain: string;
  fuelType: string;
  description: string;
  vehicleUrl: string;
  photoUrls: string[];
  photoCount: number;
  internalLocation: string;
  uploadedPhotos: string[];
  status: PostingStatus;
  personalPosted: boolean;
  businessPosted: boolean;
  postText: string;
  generationCount: number;
  lastUpdated: string;
};

export type ImportDebugInfo = {
  fileName: string;
  worksheetName: string;
  totalRawRows: number;
  rawPreviewRows: string[][];
  detectedHeaderRow: number | null;
  detectedColumns: string[];
  message: string;
};

export type InventoryImportResult = {
  vehicles: Vehicle[];
  debug: ImportDebugInfo;
};

export type DashboardCounts = {
  total: number;
  ready: number;
  needsPhotos: number;
  needsReview: number;
  personal: number;
  business: number;
  notPosted: number;
};
