export interface Pantry {
  id: number;
  name: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  lastUpdated: string;
  fullnessPercent: number;
  distance?: number;
}

export interface InventoryCategory {
  id: number;
  pantryId: number;
  category: string;
  items: string[];
  capturedAt: string;
}
