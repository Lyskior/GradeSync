
import { createClient } from
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL =
  "https://zppemtoywcxakjoeantt.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_CKEWk_BtJpZy316fepmt9A_lXEAJxmE";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export async function signIn(email, password) {
  const { data, error } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (error) throw error;

  return data;
}

export async function signOut() {
  const { error } =
    await supabase.auth.signOut();

  if (error) throw error;
}

export async function getUser() {
  const { data, error } =
    await supabase.auth.getUser();

  if (error) return null;

  return data.user;
}

export async function saveGrades(courses) {
  const user = await getUser();

  if (!user) {
    throw new Error("Please sign in first.");
  }

  if (!Array.isArray(courses)) {
    throw new Error("Invalid grade data.");
  }

  const { data, error } = await supabase
    .from("grade_snapshots")
    .insert({
      user_id: user.id,
      courses,
    })
    .select()
    .single();

  if (error) throw error;

  return data;
}

export async function loadGrades() {
  const user = await getUser();

  if (!user) return null;

  const { data, error } = await supabase
    .from("grade_snapshots")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", {
      ascending: false,
    })
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  return data;
}

export async function loadHistory() {
  const user = await getUser();

  if (!user) return [];

  const { data, error } = await supabase
    .from("grade_snapshots")
    .select("id, courses, created_at")
    .eq("user_id", user.id)
    .order("created_at", {
      ascending: true,
    });

  if (error) throw error;

  return data;
}

export async function saveSimulation(
  courseName,
  simulationData
) {
  const user = await getUser();

  if (!user) {
    throw new Error("Please sign in first.");
  }

  const { error } = await supabase
    .from("simulations")
    .upsert({
      user_id: user.id,
      course_name: courseName,
      simulation_data: simulationData,
      updated_at: new Date().toISOString(),
    }, {
      onConflict: "user_id,course_name",
    });

  if (error) throw error;
}

export async function loadSimulation(courseName) {
  const user = await getUser();

  if (!user) return null;

  const { data, error } = await supabase
    .from("simulations")
    .select("simulation_data")
    .eq("user_id", user.id)
    .eq("course_name", courseName)
    .maybeSingle();

  if (error) throw error;

  return data?.simulation_data ?? null;
}
