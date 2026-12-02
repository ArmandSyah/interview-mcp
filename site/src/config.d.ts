export function validateConfig(input: Record<string, string | undefined>): {
  supabaseUrl?: string;
  accountsReady: boolean;
  billingReady: boolean;
};
