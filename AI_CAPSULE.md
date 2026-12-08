📦 THE ESG PLATFORM CAPSULE (Master Handoff)
Purpose: This document is the absolute source of truth for the Davis & Shirtliff (Dayliff) ESG & Partnerships Platform. If you (or a future AI assistant) need to add features, fix bugs, or upgrade the system, read this first. It contains the architecture, the strict business logic, the database schema, and the rules of engagement.

0. The Golden Rules (For AI Assistants)
NEVER rush to code. Always confirm alignment and produce a plan first.

Full File Replacements Only. Do not provide partial code snippets (no "replace line 42"). Output the entire file contents so the user can copy-paste.

Strict Separation of Scoring.

Department Score: ONLY plan tasks tied to a KPI/Goal/Key Number.

Individual Score: ALL tasks (Plan, Project, Ad-hoc) + Initiative actions + Consumption logs.

No New Folders. The project uses a flat architecture (app/components, app/utils, app/dashboard). Do not introduce /lib or /hooks.

Images: Use Unsplash URLs for hero images (e.g., https://images.unsplash.com/photo-...).

Styling: Tailwind CSS. Dark mode is mandatory (Slate 950 background, Slate 900 cards, Emerald/Blue accents).

1. Tech Stack & Infrastructure
Framework: Next.js 16 (App Router, Turbopack)

Language: TypeScript

Database & Auth: Supabase (PostgreSQL + RLS)

Styling: Tailwind CSS v4

Icons: Lucide-React

Hosting: Vercel (Free Tier) + Supabase (Free Tier)

Real-time: Supabase Realtime (Enabled on tasks, evidence, task_comments, projects, profiles, meetings).

2. Database Schema & RLS
All tables must have RLS enabled with CREATE POLICY "Allow auth full access" ON [table] FOR ALL TO authenticated USING (true) WITH CHECK (true);

Core Tables
profiles: id, full_name, role ('manager' | 'staff'), can_approve (boolean).

tasks: id, title, description, task_type ('plan', 'project', 'ad_hoc', 'kpi', 'goal', 'key_number'), project_id, assigned_to, dependency (e.g., 'KPI:123', 'GOAL:456', 'KEY:789'), weight (1,2,3), period, due_date, status ('To Do', 'In Progress', 'Blocked', 'Pending Evidence', 'Verified'), start_date, recurrence_rule, notes, phase (for projects), greenwash_overridden.

evidence: id, task_id, evidence_link, file_url, uploaded_by, verified_by_manager, uploaded_at.

task_comments: id, task_id, user_id, content, created_at.

task_assignees (Helpers): task_id, profile_id.

projects: id, name, project_type ('CSR Project', 'Grant Project (RBF/OBA)', 'Grant Project (MBG/Matching)', 'Internal Project'), status, partner_id, start_date, target_end_date, bc_job_link, bc_job_number, interventions (array), tie_to_plan, period.

project_sites: id, project_id, name, location, approved_quote, actual_spend, c_cost, partner_revenue.

partners: id, name, category, pipeline_stage, cost_sharing_ratio, zoho_link, partnership_terms, contract_value.

partner_contacts: id, partner_id, name, role, email, phone.

meetings: id, title, date, minutes_summary, category, project_id, goal_id, partner_id, is_recurring, recurrence_rule, created_by.

score_snapshots: id, period, scope, score, captured_at, total_weight, verified_weight.

timeline_logs: id, task_id, old_date, new_date, reason, changed_by.

plan_uploads: id, uploaded_by, file_url.

Flagship Tables
pillars: id, name (e.g., 'Fuel Consumption'), scope ('Scope 1', 'Scope 2', 'Scope 3', 'Carbon Sink'), theme_color, hero_image_url, default_unit, emission_factor, formula_display_string.

initiatives: id, pillar_id, title, description, target_value, status, context, data_to_collect, evidence_url.

initiative_actions: id, initiative_id, title, completed.

consumption_logs: id, pillar_id, period_start, period_end, raw_quantity, calculated_co2e, verification_status ('Pending', 'Verified').

evidence_files: id, log_id, file_url, file_type, uploaded_by, verified_by, verified_at.

esg_tasks: id, title, description, due_date, status, pillar_id.

target_settings: id, target_name, target_reduction, target_year.

3. Core Business Logic (The Math Engine)
A. Task Center (app/dashboard/plan/page.tsx)
Reassignment Flow: Staff requests reassignment → Task status becomes Blocked + [REASSIGNMENT REQUEST] comment. Lydia sees it at the top of the Task Center in red. When she reassigns, the comment deletes and status returns to In Progress.

Evidence Upload: Staff clicks "Mark Complete" → Opens modal → Can add multiple links/notes → Status becomes Pending Evidence.

Project Tasks: The Add Task modal has a Type selector. If 'Project Task' is chosen, the user only selects a project and is immediately redirected to the Project Card (/dashboard/projects/[id]) to create the task there (using the project's specific lifecycle phases).

B. Scoring Logic (app/utils/score.ts)
Department Score: Filters tasks where task_type === 'plan' AND dependency starts with KPI:, GOAL:, or KEY:.

Score = (Verified Plan Task Weight / Total Plan Task Weight) * 100

Individual Scores: Filters tasks where assigned_to === profileId. (Future update: will also pull from esg_tasks and consumption_logs).

Greenwashing: A task is greenwashed if status === 'Verified' but hasVerifiedEvidence === false.

C. Flagship Logic (app/dashboard/flagship/page.tsx)
Scope 1: Fuel

Scope 2: Power

Scope 3: Water, Paper, Flights

Carbon Sink: Trees

Net Balance: (Gross Emissions) - (Total Sequestration)

Target %: (Total Sequestration / Target Reduction) * 100

Audit Flow: A consumption log is Pending until an evidence link is uploaded. Once uploaded, it becomes Verified and locks.

Initiatives: Guided by Templates (with Data to Collect field) or Custom-built via the "+ Custom" modal.

D. Project Logic (app/dashboard/projects/[id]/page.tsx)
Dynamic Lifecycles:

CSR: Assessment, Procurement, Installation, Commissioning, Reconciliation.

RBF/OBA: Contracting, Pre-Financed, Output Delivery, IVA, Claim.

MBG/Matching: Inception, Procurement, Implementation, M&E, Audit.

Internal: Business Case, Budget, Execution, UAT, Handover.

Financials: Automatically calculates Variance (Approved - Actual) and Profit (Revenue - C-Cost) from project_sites.

Reports: Generates a printable HTML report with inline CSS (print-color-adjust: exact !important;) showing Status Dashboard, Metrics, and RAID log.

E. Real-time Sync (app/utils/useRealtime.ts)
Listens to postgres_changes on all core tables.

Dispatches window.dispatchEvent(new Event("realtime-update")).

Pages listen for this event and re-fetch their specific data.

4. Key Features & UI Patterns
Dashboard (app/dashboard/page.tsx):

Live Department Score (Strict Plan Tasks only).

Flagship Teaser Widget (Wind turbine image + live Net Carbon Balance).

Verification Alert (only appears for Managers or delegated staff if pendingCount >= 5).

Task Center (app/dashboard/plan/page.tsx):

Tabs for Plan, Project, Ad-Hoc.

Calendar View (Drag & Drop to reschedule).

Auto-Distribute (Wand icon) to balance weight across timelines.

Audit Center (app/dashboard/audit/page.tsx):

Real-time counts of Pending, Greenwashed, Verified.

Rejection flow: Click Reject → adds [REJECTED] comment → task turns red on Staff's screen.

Partner CRM (app/dashboard/partners/page.tsx):

Multi-contact support via partner_contacts table.

360 Profile view showing linked projects, interactions, and revenue.

Meeting Hub (app/dashboard/meetings/page.tsx):

Auto-categorizes into Partner/Project/Plan meeting based on linked IDs.

Extracts AI JSON from pasted notes to create deliverables.

Monday Report (app/dashboard/reports/page.tsx):

Printable briefing. Includes Overdue tasks, This Week's tasks, Next Week's tasks, and previous meeting minutes.

5. How to Update the Platform (Prompts for Future AI)
To add a new feature:

"Read the Capsule. I want to add [Feature]. Look at the current [specific_file.tsx]. Propose the plan first. Once I say GO, give me the full file contents. Ensure you don't break the strict Department Score logic."

To fix a bug:

"Read the Capsule. I am getting this error: [Paste Error]. The issue is in [file_name]. Here is the current file contents: [Paste code]. Fix it and give me the full file."

To update the database:

"Read the Capsule. I need a new table for [Purpose]. Give me the exact SQL to run in Supabase, including the RLS policies."

6. Deployment & Maintenance
Local Testing: npm run dev

Push to Prod: git add . → git commit -m "Update" → git push origin main. Vercel will auto-deploy.

Supabase: Keep an eye on the Free Tier limits (500MB DB, 1GB Storage). Use Google Drive links for evidence to save space.

Cache Disabled: The Next.js dev overlay showing "Cache disabled" is normal in local development.