export type PantryHoursType = 'always_open' | 'location_dependant_hours';

export interface PantryLatestPhoto {
  storagePath: string;
  downloadUrl: string;
  createdAt?: string;
  analysisMode?: string;
}

export interface Pantry {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  lastUpdated: string;
  fullnessPercent: number;
  hoursType: PantryHoursType;
  inventoryCategories: string[];
  inventoryPreview: string[];
  inventoryKeywords: string[];
  latestPhoto?: PantryLatestPhoto | null;
  distance?: number;
}

export interface InventoryCategory {
  id: string;
  pantryId: string;
  category: string;
  items: string[];
  capturedAt: string;
}
