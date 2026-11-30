import { cache } from 'react';
import { createClient } from '@/lib/supabase/server'

export const getAuthGymContext = cache(async () => {
    const supabase = await createClient();

    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
        return { supabase, user: null, gym: null }
    }
    
    // Fetch the gym associated with the user
    const { data: gym, error: gymError } = await supabase
        .from('gyms')
        .select('id, name, phone, logo_url, banner_url, is_onboarded')
        .eq('owner_id', user.id)
        .maybeSingle();

    if (gymError) {
        return { supabase, user, gym: null }
    }

    return { supabase, user, gym };
})