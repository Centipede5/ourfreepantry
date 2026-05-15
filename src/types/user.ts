export type AuthProvider = 'password' | 'google';

export interface AppUser {
  id: number;
  provider: AuthProvider;
  name: string;
  username: string;
  email: string;
  score: number;
  createdAt: string;
  updatedAt: string;
}
