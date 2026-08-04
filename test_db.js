import { createClient } from '@supabase/supabase-js';

const supabaseUrl = "https://lzyvqqmwjjtveavxndev.supabase.co";
const supabaseKey = "sb_publishable_eBjv3oYZa4pftoPk91lkgg_RLCMQrx1"; // wait, let's also try the anon key if this doesn't work.

const supabase = createClient(supabaseUrl, supabaseKey);

async function test() {
  const { data, error } = await supabase.from('question_paper').select('*');
  if (error) {
    console.error('Error fetching question papers:', error);
  } else {
    console.log('Question papers:', JSON.stringify(data, null, 2));
  }
}

test();
