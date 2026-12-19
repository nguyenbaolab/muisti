import { createStudyLog } from './studyLog'
import { supabase } from './supabase'

/** App-wide study log bound to the real Supabase client. Import this from pages. */
export const studyLog = createStudyLog(supabase)
