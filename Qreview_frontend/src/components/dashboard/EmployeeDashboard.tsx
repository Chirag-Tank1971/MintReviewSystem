import React, { useEffect, useState } from 'react';
import { Briefcase, Building2, CalendarDays, Download, Hash, Target, Trophy, UserRound } from 'lucide-react';
import type { DashboardMyReview, DashboardSummary } from '../../types';
import { api } from '../../services/api';
import { cn } from '../../utils/cn';
import { downloadChampsPdf } from '../../utils/salesChampsExport';
import { formatAmount, formatPercent, percentAchievement, type AchievementReport, type AchievementRow } from '../../utils/achievementSheet';
import { Card, Navigate, Stat, StatRow, TodoCard } from './DashboardKit';
import { RATING_BAND_LABELS, daysUntil, formatMonthYear, formatShortDate } from './format';
import { ImprovementPlanCard, MyAppraisalCard, MyReviewCard, MyScoreCard } from './RoleDashboards';

/**
 * Employee dashboard. Everything on it comes from the employee's own records (profile, current review,
 * KRAs, appraisal, to-do list, and the Sales Champs / Achievement reports when they have any).
 * A section with nothing to show is left out instead of being filled with placeholders.
 */

/**
 * Departments that get their own section leading the page. A department not listed here simply
 * gets the standard dashboard, so adding a department never breaks anything.
 */
const DEPARTMENT_LEADS: { section: 'sales'; match: RegExp }[] = [{ section: 'sales', match: /sales/i }];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

/** "2 yr 3 mo" from a joining date, or null when the date is missing or in the future. */
function tenureText(joiningDate?: string): string | null {
  if (!joiningDate) return null;
  const d = new Date(joiningDate);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth()) - (now.getDate() < d.getDate() ? 1 : 0);
  if (months < 0) return null;
  if (months < 1) return 'Less than a month';
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ Profile strip */

interface Fact {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}

const ProfileStrip: React.FC<{ me: DashboardMyReview }> = ({ me }) => {
  const e = me.employee;
  const reportsTo = e.reportsDirectlyToHod ? e.hodName : e.managerName;
  const facts = (
    [
      e.departmentName && { icon: Building2, label: 'Department', value: e.departmentName },
      e.employeeCode && { icon: Hash, label: 'Employee ID', value: e.employeeCode },
      reportsTo && { icon: UserRound, label: e.reportsDirectlyToHod ? 'Reports to (HOD)' : 'Reporting manager', value: reportsTo },
      !e.reportsDirectlyToHod && e.hodName && { icon: UserRound, label: 'Head of department', value: e.hodName },
      e.cycleName && { icon: CalendarDays, label: 'Appraisal cycle', value: e.cycleName },
      tenureText(e.joiningDate) && { icon: Briefcase, label: 'With the company', value: tenureText(e.joiningDate) as string },
    ] as (Fact | false | undefined | '' | null)[]
  ).filter((f): f is Fact => Boolean(f));

  return (
    <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 p-5">
      <div className="flex items-center gap-4">
        <div
          aria-hidden="true"
          className="w-12 h-12 rounded-full bg-indigo-600 text-white flex items-center justify-center text-base font-semibold shrink-0"
        >
          {initials(e.name) || '?'}
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate">{e.name}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 truncate">
            {[e.designationName, e.departmentName].filter(Boolean).join(' · ') || 'Employee'}
          </p>
        </div>
      </div>
      {facts.length > 0 && (
        <dl className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-x-6 gap-y-3">
          {facts.map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <f.icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{f.label}</span>
              </dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white truncate" title={f.value}>
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};

/* ------------------------------------------------------------------ Key numbers */

function keyNumbers(me: DashboardMyReview, data: DashboardSummary, onNavigate: Navigate): Stat[] {
  const r = me.currentReview;
  const a = me.activeAppraisal;

  // Current review
  const selfPending = Boolean(r && r.stage === 'MANAGER' && !r.isSelfSubmitted);
  const stageHint = !r
    ? 'No review opened for you yet'
    : r.stage === 'CLOSED'
    ? 'Completed'
    : selfPending
    ? 'Your self-assessment is pending'
    : r.stage === 'MANAGER'
    ? 'With your manager'
    : r.stage === 'HOD'
    ? 'With your HOD'
    : 'With HR';

  // Review due
  const dueIso = r?.dueDate || data.period?.dueDate;
  const days = dueIso ? daysUntil(dueIso) : null;
  const closed = r?.stage === 'CLOSED';
  const due: Stat = closed
    ? { label: 'Review due', value: 'Done', hint: 'This review is complete', tone: 'good' }
    : days === null
    ? { label: 'Review due', value: '–', hint: 'No due date set' }
    : days < 0
    ? { label: 'Review due', value: String(-days), suffix: days === -1 ? 'day overdue' : 'days overdue', hint: `Was due ${formatShortDate(dueIso)}`, tone: 'bad' }
    : days === 0
    ? { label: 'Review due', value: 'Today', hint: `Due ${formatShortDate(dueIso)}`, tone: 'warn' }
    : { label: 'Review due', value: String(days), suffix: days === 1 ? 'day left' : 'days left', hint: `Due ${formatShortDate(dueIso)}`, tone: days <= 7 ? 'warn' : 'default' };

  // Annual appraisal
  const appraisal: Stat = me.activePip
    ? { label: 'Annual appraisal', value: 'On hold', hint: 'Improvement plan is active', tone: 'warn' }
    : a?.isLocked
    ? {
        label: 'Annual appraisal',
        value: a.hrApprovedIncrement !== undefined ? `+${a.hrApprovedIncrement}%` : 'Released',
        hint: `FY ${a.appraisalYear} increment released`,
        tone: 'good',
      }
    : a
    ? { label: 'Annual appraisal', value: 'In progress', hint: `FY ${a.appraisalYear}` }
    : me.nextAppraisal
    ? { label: 'Next appraisal', value: formatMonthYear(me.nextAppraisal.month, me.nextAppraisal.year), hint: me.nextAppraisal.cycleName }
    : { label: 'Annual appraisal', value: '–', hint: 'No appraisal cycle assigned yet' };

  return [
    {
      label: 'Current review',
      // "2026-Q4 (Oct - Dec)" is too long for a tile: keep the quarter and put the months in the hint
      value: r ? r.periodName.replace(/\s*\(.*\)\s*$/, '') : '–',
      hint: r && /\(.*\)/.test(r.periodName) ? `${stageHint} · ${r.periodName.match(/\((.*)\)/)![1]}` : stageHint,
      tone: selfPending ? 'warn' : closed ? 'good' : 'default',
      onClick: () => onNavigate('reviews'),
    },
    {
      label: 'Rolling score',
      value: me.rollingScore > 0 ? me.rollingScore.toFixed(2) : '–',
      suffix: me.rollingScore > 0 ? '/ 5' : undefined,
      hint: me.ratingBand ? RATING_BAND_LABELS[me.ratingBand] || me.ratingBand : 'Shown after your first evaluated quarter',
      progress: me.rollingScore > 0 ? (me.rollingScore / 5) * 100 : undefined,
    },
    due,
    appraisal,
  ];
}

/* ------------------------------------------------------------------ KRA scorecard */

const ratingTone = (rating: number) => (rating >= 4 ? 'bg-emerald-500' : rating >= 3 ? 'bg-indigo-500' : 'bg-amber-500');

const KraScorecard: React.FC<{ me: DashboardMyReview; onNavigate: Navigate }> = ({ me, onNavigate }) => {
  const total = me.kras.reduce((s, k) => s + (k.weight || 0), 0);
  return (
    <Card
      title="My KRA scorecard"
      subtitle={me.kras.length ? `${me.kras.length} ${me.kras.length === 1 ? 'goal' : 'goals'} · weights add up to ${total}%` : undefined}
      action={me.kras.length ? { label: 'Details', onClick: () => onNavigate('reviews') } : undefined}
    >
      {me.kras.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No KRAs are assigned to you yet. They appear here as soon as one is created or uploaded for you.
        </p>
      ) : (
        <>
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
          {me.ratedPeriodName && me.kras.some((k) => k.lastRating)
            ? `Ratings are from ${me.ratedPeriodName}, your latest evaluated review, out of 5. A bar is the rating, not progress.`
            : 'No quarter has been evaluated yet, so there are no ratings to show.'}
        </p>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {me.kras.map((k) => {
            const rated = typeof k.lastRating === 'number' && k.lastRating > 0;
            return (
              <li key={k.title} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <Target className="w-4 h-4 mt-0.5 text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-white" title={k.description || undefined}>
                      {k.title}
                    </p>
                    {k.target && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium">Target:</span> {k.target}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                    {k.weight}%
                  </span>
                </div>
                <div className="mt-2 pl-7 flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    {rated && <div className={cn('h-full rounded-full', ratingTone(k.lastRating as number))} style={{ width: `${Math.min(100, ((k.lastRating as number) / 5) * 100)}%` }} />}
                  </div>
                  <span className="w-20 text-right text-xs tabular-nums text-slate-600 dark:text-slate-300">
                    {rated ? `${k.lastRating} / 5` : <span className="text-slate-400">Not rated yet</span>}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        </>
      )}
    </Card>
  );
};

/* ------------------------------------------------------------------ Sales section */

/** Sales Champs scheme + Sales Achievement for this employee. Only what actually exists is shown. */
const SalesSection: React.FC<{ employeeId?: string; onNavigate: Navigate }> = ({ employeeId, onNavigate }) => {
  const [champs, setChamps] = useState<any | null>(null);
  const [ach, setAch] = useState<{ report: AchievementReport; row: AchievementRow } | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!employeeId) return;
    let alive = true;
    api
      .getMySalesChampsReports(employeeId)
      .then((docs) => alive && Array.isArray(docs) && docs.length > 0 && setChamps(docs[0]))
      .catch(() => {});
    api
      .getMyAchievementReports()
      .then((reports: AchievementReport[]) => {
        const report = (reports || []).find((r) => r.rows?.some((x) => x.employeeId === employeeId));
        const row = report?.rows.find((x) => x.employeeId === employeeId);
        if (alive && report && row) setAch({ report, row });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [employeeId]);

  if (!champs && !ach) return null;

  const topSlab = champs
    ? Math.max(0, ...((champs.slabs || []) as { salesIncentiveLacs?: number }[]).map((s) => Number(s.salesIncentiveLacs) || 0))
    : 0;
  const pct = ach ? percentAchievement(ach.row) : null;

  const download = async () => {
    if (!champs) return;
    setDownloading(true);
    try {
      await downloadChampsPdf({
        employeeName: champs.employeeName,
        financialYear: champs.financialYear,
        fyDateRange: champs.fyDateRange,
        publishedDate: champs.publishedDate,
        gm2TargetCr: champs.gm2TargetCr,
        slabs: champs.slabs,
        mintValue: champs.mintValue,
        incentiveSchemeName: champs.incentiveSchemeName,
        rules: champs.rules,
        customRuleText: champs.customRuleText,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className={cn('grid grid-cols-1 gap-4', champs && ach && 'lg:grid-cols-2')}>
      {champs && (
        <Card
          title={`MINT Champs · ${champs.financialYear}`}
          subtitle="Your approved sales incentive scheme"
          action={{ label: 'View scheme', onClick: () => onNavigate('sales_champs') }}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">GM2 target</p>
              <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">₹{champs.gm2TargetCr}</p>
            </div>
            {topSlab > 0 && (
              <div className="ml-auto text-right">
                <p className="text-xs text-slate-500 dark:text-slate-400">Top incentive slab</p>
                <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{topSlab.toFixed(2)} Lacs</p>
              </div>
            )}
          </div>
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <button
              type="button"
              disabled={downloading}
              onClick={download}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> {downloading ? 'Downloading…' : 'Download PDF'}
            </button>
          </div>
        </Card>
      )}

      {ach && (
        <Card
          title={`Sales achievement · ${ach.report.financialYear}`}
          subtitle="Your approved result for the year"
          action={{ label: 'View sheet', onClick: () => onNavigate('sales_champs') }}
        >
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">{formatPercent(pct)}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">achievement</span>
          </div>
          {pct !== null && (
            <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(0, Math.min(100, pct * 100))}%` }} />
            </div>
          )}
          <dl className="mt-4 grid grid-cols-3 gap-3">
            {[
              ['Target achieved', ach.row.targetAchieved],
              ['Actual target', ach.row.actualTarget],
              ['Turnover', ach.row.turnover],
            ].map(([label, value]) => (
              <div key={label as string} className="min-w-0">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{label}</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white tabular-nums truncate">{formatAmount(value as number)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ Page */

export const EmployeeDashboard: React.FC<{
  data: DashboardSummary;
  me: DashboardMyReview;
  onNavigate: Navigate;
  onOpenLetter: () => void;
}> = ({ data, me, onNavigate, onOpenLetter }) => {
  const department = me.employee.departmentName || '';
  const leads = DEPARTMENT_LEADS.filter((d) => d.match.test(department)).map((d) => d.section);
  const salesLeads = leads.includes('sales');
  const sales = <SalesSection employeeId={me.employee.id} onNavigate={onNavigate} />;

  return (
    <div className="space-y-4">
      <ProfileStrip me={me} />
      <StatRow stats={keyNumbers(me, data, onNavigate)} />

      {me.activePip && (me.activePip.status === 'ACTIVE' || me.activePip.status === 'EXTENDED') && (
        <ImprovementPlanCard plan={me.activePip} onNavigate={onNavigate} />
      )}

      {/* A department that has its own section leads with it */}
      {salesLeads && sales}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <TodoCard tasks={data.tasks} onNavigate={onNavigate} />
          <MyReviewCard me={me} data={data} onNavigate={onNavigate} />
          <KraScorecard me={me} onNavigate={onNavigate} />
        </div>
        <div className="space-y-4 min-w-0">
          <MyScoreCard me={me} />
          <MyAppraisalCard me={me} onOpenLetter={onOpenLetter} />
        </div>
      </div>

      {/* Anyone else who has sales records still sees them, below the standard sections */}
      {!salesLeads && sales}
    </div>
  );
};
