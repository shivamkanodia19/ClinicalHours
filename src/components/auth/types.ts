export interface HospitalOption {
  id: string;
  name: string;
  location: string;
  type: string;
  website?: string;
}

export type AuthField = "email" | "password" | "fullName" | "phone";
export type FieldErrors = Partial<Record<AuthField, string>>;
