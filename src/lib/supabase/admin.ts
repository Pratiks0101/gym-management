import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    console.log('[ADMIN CLIENT KEY]', {
    exists: Boolean(serviceKey),
    length: serviceKey.length,
    prefix: serviceKey.slice(0, 10),
    suffix: serviceKey.slice(-6),
    });
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
            },
        }
    )
}