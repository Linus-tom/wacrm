'use client';

import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Settings2,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import {
  addDays,
  civilDate,
  civilKey,
  dayBoundary,
  isoDay,
  parsePolicy,
  type SchedulingPolicy,
  type Shift,
} from '@/aglabs/agenda/policy';

type Week = {
  professionals: { id: string; name: string }[];
  selected: string;
  policy: SchedulingPolicy | null;
  timeZone: string;
  week: string;
  today: string;
  canEdit: boolean;
  reservations: { id: string; starts_at: string; ends_at: string }[];
};
const dayNames = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
];
const shortDate = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});

function PolicyEditor({ week, onSaved }: { week: Week; onSaved: () => void }) {
  const [draft, setDraft] = useState<SchedulingPolicy>(
    week.policy ?? {
      timeZone: week.timeZone,
      durationMinutes: 30,
      stepMinutes: 15,
      shifts: [],
    }
  );
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const change = (i: number, value: Partial<Shift>) =>
    setDraft((state) => ({
      ...state,
      shifts: state.shifts.map((s, j) => (i === j ? { ...s, ...value } : s)),
    }));
  const field = 'rounded-md border bg-background px-2 py-1.5';
  return (
    <form
      className="bg-card space-y-4 rounded-lg border p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        const policy = parsePolicy(draft);
        if (!policy) {
          setStatus(
            'Revise o fuso e os turnos. Turnos do mesmo dia não podem se sobrepor.'
          );
          return;
        }
        setStatus('');
        setSaving(true);
        try {
          const result = await fetch(
            `/api/aglabs/agenda?professional=${encodeURIComponent(week.selected)}`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(policy),
            }
          );
          if (!result.ok) throw new Error();
          onSaved();
        } catch {
          setStatus(
            'Não foi possível salvar. Recarregue a Agenda e tente novamente.'
          );
        } finally {
          setSaving(false);
        }
      }}
    >
      <h2 className="font-semibold">Expediente da profissional</h2>
      <p className="text-muted-foreground text-sm">
        Use mais de um turno para separar manhã e tarde. Dia sem turno fica
        fechado. Salvar a configuração não altera reservas existentes.
      </p>
      <fieldset disabled={saving} className="space-y-4">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Fuso horário
            <input
              className={field}
              maxLength={80}
              required
              value={draft.timeZone}
              onChange={(e) => setDraft({ ...draft, timeZone: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Duração (min)
            <input
              type="number"
              className={`${field} w-28`}
              min={5}
              max={480}
              required
              value={draft.durationMinutes}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  durationMinutes: e.target.valueAsNumber || 0,
                })
              }
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Grade (min)
            <input
              type="number"
              className={`${field} w-28`}
              min={5}
              max={120}
              required
              value={draft.stepMinutes}
              onChange={(e) =>
                setDraft({ ...draft, stepMinutes: e.target.valueAsNumber || 0 })
              }
            />
          </label>
        </div>
        {draft.shifts.map((shift, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <select
              aria-label={`Dia do turno ${i + 1}`}
              className={field}
              value={shift.day}
              onChange={(e) => change(i, { day: Number(e.target.value) })}
            >
              {dayNames.map((day, j) => (
                <option key={day} value={j + 1}>
                  {day}
                </option>
              ))}
            </select>
            <input
              aria-label={`Início do turno ${i + 1}`}
              className={field}
              required
              type="time"
              value={shift.opens}
              onChange={(e) => change(i, { opens: e.target.value })}
            />
            <span aria-hidden="true">–</span>
            <input
              aria-label={`Fim do turno ${i + 1} (HH:MM)`}
              className={`${field} w-24`}
              inputMode="numeric"
              placeholder="HH:MM"
              required
              maxLength={5}
              value={shift.closes}
              onChange={(e) => change(i, { closes: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remover turno ${i + 1}`}
              onClick={() =>
                setDraft({
                  ...draft,
                  shifts: draft.shifts.filter((_, j) => i !== j),
                })
              }
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={draft.shifts.length >= 28}
            onClick={() =>
              setDraft({
                ...draft,
                shifts: [
                  ...draft.shifts,
                  { day: 1, opens: '08:00', closes: '12:00' },
                ],
              })
            }
          >
            Adicionar turno
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar expediente'}
          </Button>
        </div>
      </fieldset>
      {status && (
        <p role="alert" className="text-destructive text-sm">
          {status}
        </p>
      )}
    </form>
  );
}

function Calendar() {
  const [date, setDate] = useState('');
  const [professional, setProfessional] = useState('');
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    data?: Week;
    error?: string;
  }>();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');
  const key = `${professional}/${date}/${version}`;
  useEffect(() => {
    const abort = new AbortController();
    const q = new URLSearchParams();
    if (professional) q.set('professional', professional);
    if (date) q.set('week', date);
    fetch(`/api/aglabs/agenda?${q}`, {
      cache: 'no-store',
      signal: abort.signal,
    })
      .then(async (response) => {
        if (!response.ok)
          return {
            key,
            error: [403, 404].includes(response.status)
              ? 'Agenda indisponível para esta empresa ou perfil.'
              : 'Não foi possível carregar a Agenda.',
          };
        return { key, data: (await response.json()) as Week };
      })
      .then((value) => {
        if (!abort.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setResult({ key, error: 'Não foi possível carregar a Agenda.' });
      });
    return () => abort.abort();
  }, [date, professional, key]);
  const week = result?.key === key ? result.data : undefined;
  const error = result?.key === key ? result.error : undefined;
  const start = week ? civilDate(week.week) : null;
  function navigate(ms: number | '') {
    setNotice('');
    setEditing(false);
    setDate(ms === '' ? '' : civilKey(ms));
  }
  return (
    <section
      className="mx-auto max-w-7xl space-y-5"
      aria-labelledby="agenda-title"
    >
      <header>
        <h1
          id="agenda-title"
          className="flex items-center gap-2 text-2xl font-semibold"
        >
          <CalendarDays className="size-6" /> Agenda
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Expediente e horários ocupados. Reservas automáticas ainda não estão
          habilitadas.
        </p>
      </header>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button
            variant="outline"
            onClick={() => {
              setProfessional('');
              navigate('');
              refresh(version + 1);
            }}
          >
            Atualizar
          </Button>
        </p>
      )}
      {!week && !error && (
        <p role="status" className="text-muted-foreground">
          Carregando semana…
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {week && start !== null && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Semana anterior"
              onClick={() => navigate(addDays(start, -7))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('')}
            >
              Hoje
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Próxima semana"
              onClick={() => navigate(addDays(start, 7))}
            >
              <ChevronRight className="size-4" />
            </Button>
            <span className="font-medium">
              {shortDate.format(start)} a {shortDate.format(addDays(start, 6))}{' '}
              · {week.week.slice(0, 4)}
            </span>
            {week.professionals.length > 1 ? (
              <select
                aria-label="Profissional"
                className="bg-background rounded-md border px-2 py-1.5"
                value={week.selected}
                onChange={(e) => {
                  setProfessional(e.target.value);
                  setEditing(false);
                  setNotice('');
                }}
              >
                {week.professionals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-muted-foreground text-sm">
                {week.professionals[0]?.name}
              </span>
            )}
            {week.canEdit && (
              <Button
                type="button"
                variant="outline"
                aria-expanded={editing}
                onClick={() => setEditing(!editing)}
              >
                <Settings2 className="size-4" /> Expediente
              </Button>
            )}
          </div>
          <p className="text-muted-foreground text-sm">
            Agenda interna · {week.timeZone}
            {week.policy
              ? ` · Duração padrão: ${week.policy.durationMinutes} min`
              : ' · Expediente ainda não configurado'}
          </p>
          {editing && week.canEdit && (
            <PolicyEditor
              key={week.selected}
              week={week}
              onSaved={() => {
                setEditing(false);
                setNotice('Expediente salvo.');
                refresh(version + 1);
              }}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {Array.from({ length: 7 }, (_, i) => {
              const day = addDays(start, i);
              const startMs = dayBoundary(day, week.timeZone);
              const endMs = dayBoundary(addDays(day, 1), week.timeZone);
              const time = new Intl.DateTimeFormat('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: week.timeZone,
              });
              const shifts = week.policy?.shifts.filter(
                (shift) => shift.day === isoDay(day)
              );
              const bookings = week.reservations.filter(
                ({ starts_at, ends_at }) =>
                  Date.parse(starts_at) < endMs && Date.parse(ends_at) > startMs
              );
              return (
                <article
                  key={day}
                  className="bg-card min-w-0 space-y-3 rounded-lg border p-3"
                  aria-current={
                    civilKey(day) === week.today ? 'date' : undefined
                  }
                >
                  <h2 className="font-medium">
                    {dayNames[i]}{' '}
                    <span className="text-muted-foreground text-sm whitespace-nowrap">
                      {shortDate.format(day)}
                    </span>
                  </h2>
                  <div className="text-muted-foreground text-sm">
                    {shifts?.length
                      ? shifts.map((shift) => (
                          <p key={shift.opens}>
                            {shift.opens}–{shift.closes}
                          </p>
                        ))
                      : week.policy
                        ? 'Fechado'
                        : 'Sem expediente definido'}
                  </div>
                  {bookings.map((slot) => (
                    <p
                      key={slot.id}
                      className="bg-primary/10 rounded p-2 text-sm"
                    >
                      Ocupado
                      <br />
                      {Date.parse(slot.starts_at) < startMs
                        ? '00:00'
                        : time.format(Date.parse(slot.starts_at))}
                      –
                      {Date.parse(slot.ends_at) >= endMs
                        ? '24:00'
                        : time.format(Date.parse(slot.ends_at))}
                    </p>
                  ))}
                  {bookings.length === 0 && (
                    <p className="text-muted-foreground text-xs">
                      Sem reservas
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
export default function AgendaPage() {
  const { accountId, user, accountRole } = useAuth();
  return <Calendar key={`${user?.id}/${accountId}/${accountRole}`} />;
}
