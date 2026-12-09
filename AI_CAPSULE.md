THE EPAS MASTER CAPSULE (Final Handoff)
Project: Davis & Shirtliff (Dayliff) ESG & Partnerships System (EPAS)
Tech Stack: Next.js 16 (App Router), React 19, Supabase (PostgreSQL + RLS + Realtime), Tailwind CSS v4, Vercel.
AI Assistant Rule: NEVER rush to code. Confirm alignment and plan first. Output FULL FILES only. Do not alter existing features.

1. The Golden Rules (Logic Engine)
Department Score: EXCLUSIVELY tracks tasks where task_type = 'plan' AND linked_key_id, linked_goal_id, or linked_kpi_id is not null. All other tasks are ignored.

Individual Scores: Tracks ALL tasks assigned to that profile (Plan, Project, Ad-hoc, and Helpers). Future: Will include ESG Tasks and Consumption Logs.

Real-time: Supabase Realtime is active. Actions instantly update the UI on all screens.

Audit Center: Only Managers (role = 'manager') or delegated approvers (can_approve = true) can click Approve/Reject. Staff can only view evidence.

Dynamic Backlog: A single PostgreSQL trigger updates the "URGENT: Verification Backlog" task. Do not create multiple tasks.

Delegation Revoke: Staff can_approve rights are instantly revoked when they hit their verification quota.

2. Database Schema (SQL to rebuild)
If this is a new chat, assume the database already has these tables and columns:

tasks: task_type ('plan', 'project', 'ad_hoc', 'kpi', 'goal', 'key_number'), linked_key_id, linked_goal_id, linked_kpi_id, meeting_id, meeting_title, greenwash_overridden, budget_2026, budget_2027, current_value.

projects: linked_key_id, linked_goal_id, linked_kpi_id, tie_to_plan, period.

profiles: can_approve, role, delegated_target.

partner_contacts: partner_id, name, role, email, phone.

meetings: partner_id, project_id, goal_id, minutes_summary.

pillars / initiatives / consumption_logs / evidence_files / target_settings: The Flagship engine.

3. Current State of the Files
Dashboard (page.tsx): Contains the editable Key Number Budgets, dynamic revenue auto-calculation for partnerships, the live carbon teaser, and strict department scoring.

Task Center (plan/page.tsx): Supports all 3 task types. Task linkages are saved to separate columns. Helpers see their tasks. Reassignment requests are handled. Multi-evidence is supported. Meeting titles are displayed.

Audit Center (audit/page.tsx): Strict verification buttons. Backlog counter is live.

Projects (page.tsx & [id]/page.tsx): Contains the Project Creation Wizard with dynamic lifecycles and Plan Linkages. Includes printable reports with dynamic colors.

Partners (page.tsx): Multi-contact support, timeline, and Action Queue.

Meetings (page.tsx): Auto-extracts tasks, links to Partner/Project/Plan, and passes meeting titles to Ad-Hoc tasks.

Flagship (page.tsx): 4-tier funnel, custom initiatives, carbon math, YTD Report. NEW: Manager Sign-off button for Initiative Evidence.

Monday Report (reports/page.tsx): Displays Overdue, This Week, Next Week, and dynamically updates the verification backlog line.