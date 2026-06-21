
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = "https://lzyvqqmwjjtveavxndev.supabase.co"
const supabaseKey = "sb_publishable_eBjv3oYZa4pftoPk91lkgg_RLCMQrx1"  


export const supabase = createClient(supabaseUrl, supabaseKey)