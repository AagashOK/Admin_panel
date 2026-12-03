
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = "https://lzyvqqmwjjtveavxndev.supabase.co"
const supabaseKey = "sb_publishable_eBjv3oYZa4pftoPk91lkgg_RLCMQrx1"  


export const supabase = createClient(supabaseUrl, supabaseKey)

type SupabaseClientWithRestHeaders = Omit<typeof supabase, "rest"> & {
  rest?: {
    headers?: Record<string, string>
  }
}

export function setAdminHeaders(username: string, role: string) {
  const client = supabase as unknown as SupabaseClientWithRestHeaders;
  if (client.rest) {
    client.rest.headers = {
      ...client.rest.headers,
      'x-admin-username': username,
      'x-admin-role': role,
    };
  }
}

export function clearAdminHeaders() {
  const client = supabase as unknown as SupabaseClientWithRestHeaders;
  if (client.rest) {
    const headers = { ...client.rest.headers };
    delete headers['x-admin-username'];
    delete headers['x-admin-role'];
    client.rest.headers = headers;
  }
}
