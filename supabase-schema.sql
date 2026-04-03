-- Run in Supabase → SQL Editor → New query → Run once.

create table if not exists public.nen_generated_scripts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  company text,
  raise_amount text,
  video_type text,
  raw_input text,
  special_instructions text,
  script text not null
);

comment on table public.nen_generated_scripts is 'Outputs from the HISOKA app';

-- Nen style reference library (version b). Populate with public Nen-style examples for RAG-style prompting.
create table if not exists public.nen_reference_library (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company text,
  raise_amount text,
  valuation text,
  investors text,
  video_length text,
  video_type text,
  full_script text,
  x_caption text,
  linkedin_caption text,
  hook_opening_line text,
  core_problem text,
  solution_product text,
  social_proof_traction text,
  cta text,
  key_nen_formulas text,
  notes_tags text
);

comment on table public.nen_reference_library is 'Nen-style reference examples for hisoka vB (patterns only; not for verbatim copy)';
