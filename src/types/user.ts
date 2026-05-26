export type AuthProvider = 'password' | 'google';

export interface AppUser {
  uid: string;
  provider: AuthProvider;
  name: string;
  username: string;
  email: string;
  score: number;
  donationTravelDistanceMiles: number;
  createdAt: string;
  updatedAt: string;
}
