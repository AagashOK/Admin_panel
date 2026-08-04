import { createClient } from '@supabase/supabase-js';

const supabaseUrl = "https://lzyvqqmwjjtveavxndev.supabase.co";
const supabaseKey = "sb_publishable_eBjv3oYZa4pftoPk91lkgg_RLCMQrx1";

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkSchema() {
  const { data, error } = await supabase.from('quiz_questions').select('*').limit(1);
  if (error) {
    console.error('Error fetching quiz_questions:', error);
  } else {
    console.log('Keys in quiz_questions row:', data.length > 0 ? Object.keys(data[0]) : 'No rows found');
    console.log('Sample row:', data[0]);
  }
}

checkSchema();
