'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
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

function normalizeTime(value: string) {
  return value.trim().replace(/^(\d{2})(\d{2})$/, '$1:$2');
}

function PolicyEditor({
  week,
  refreshing,
  onSaved,
}: {
  week: Week;
  refreshing: boolean;
  onSaved: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const initialPolicy = week.policy ?? {
    timeZone: week.timeZone,
    durationMinutes: 30,
    stepMinutes: 15,
    shifts: [],
  };
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SchedulingPolicy>(initialPolicy);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const change = (index: number, value: Partial<Shift>) =>
    setDraft((state) => ({
      ...state,
      shifts: state.shifts.map((shift, i) =>
        i === index ? { ...shift, ...value } : shift
      ),
    }));

  return (
    <Sheet
      open={open}
      disablePointerDismissal
      onOpenChange={(next, event) => {
        if (saving || (next && refreshing)) {
          event.cancel();
          return;
        }
        if (next) {
          setDraft(initialPolicy);
          setStatus('');
        }
        setOpen(next);
      }}
    >
      <SheetTrigger
        render={
          <Button type="button" variant="outline" aria-disabled={refreshing} />
        }
      >
        <Settings2 className="size-4" /> Expediente
      </SheetTrigger>
      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[32rem]"
        showCloseButton={false}
        initialFocus={title}
      >
        <div className="border-b px-4 py-4 pr-14 sm:px-5 sm:pr-14">
          <SheetTitle
            ref={title}
            tabIndex={-1}
            className="text-lg font-semibold outline-none"
          >
            Configurar expediente
          </SheetTitle>
          <SheetDescription>
            {week.professionals.find((p) => p.id === week.selected)?.name}
          </SheetDescription>
          <SheetClose
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute top-4 right-4"
                aria-label="Fechar expediente"
                disabled={saving}
              />
            }
          >
            <X className="size-4" />
          </SheetClose>
        </div>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={async (event) => {
            event.preventDefault();
            if (saving) return;
            const policy = parsePolicy({
              ...draft,
              timeZone: draft.timeZone.trim(),
              shifts: draft.shifts.map((shift) => ({
                ...shift,
                opens: normalizeTime(shift.opens),
                closes: normalizeTime(shift.closes),
              })),
            });
            if (!policy) {
              setStatus(
                'Confira o fuso e os horários: o início deve vir antes do fim e os turnos não podem se sobrepor.'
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
              setOpen(false);
              onSaved();
            } catch {
              setStatus(
                'Não foi possível salvar o expediente. Seus ajustes continuam aqui; tente novamente.'
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
            <fieldset disabled={saving} className="grid grid-cols-2 gap-3">
              <legend className="mb-2 text-sm font-semibold">
                Regras de agendamento
              </legend>
              <label className="flex min-w-0 flex-col gap-1.5 font-medium">
                Duração (min)
                <Input
                  type="number"
                  min={5}
                  max={480}
                  required
                  value={draft.durationMinutes || ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      durationMinutes: e.target.valueAsNumber || 0,
                    })
                  }
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 font-medium">
                Oferecer a cada (min)
                <Input
                  type="number"
                  min={5}
                  max={120}
                  required
                  value={draft.stepMinutes || ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      stepMinutes: e.target.valueAsNumber || 0,
                    })
                  }
                />
              </label>
              <label className="col-span-2 flex min-w-0 flex-col gap-1.5 font-medium">
                Fuso horário
                <Input
                  maxLength={80}
                  required
                  value={draft.timeZone}
                  placeholder="America/Sao_Paulo"
                  onChange={(e) =>
                    setDraft({ ...draft, timeZone: e.target.value })
                  }
                />
              </label>
            </fieldset>
            <fieldset disabled={saving} className="mt-5">
              <legend className="text-sm font-semibold">
                Horários da semana
              </legend>
              <p className="text-muted-foreground mt-1 mb-2 text-xs">
                Adicione dois turnos para ter uma pausa. Dias sem turno ficam
                fechados.
              </p>
              <div className="divide-border divide-y rounded-lg border">
                {dayNames.map((day, index) => {
                  const shifts = draft.shifts.flatMap((shift, i) =>
                    shift.day === index + 1 ? [{ shift, i }] : []
                  );
                  return (
                    <div
                      key={day}
                      className="px-2.5 py-1.5 sm:px-3"
                      role="group"
                      aria-label={day}
                    >
                      <div className="flex min-h-7 items-center justify-between gap-2">
                        <span className="font-medium">{day}</span>
                        <div className="flex items-center gap-2">
                          {!shifts.length && (
                            <span className="text-muted-foreground text-xs">
                              Fechado
                            </span>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Adicionar turno: ${day}`}
                            title={`Adicionar turno: ${day}`}
                            disabled={draft.shifts.length >= 28}
                            onClick={() =>
                              setDraft((state) => ({
                                ...state,
                                shifts: [
                                  ...state.shifts,
                                  {
                                    day: index + 1,
                                    opens: shifts.length ? '' : '08:00',
                                    closes: shifts.length ? '' : '12:00',
                                  },
                                ],
                              }))
                            }
                          >
                            <Plus className="size-4" />
                          </Button>
                        </div>
                      </div>
                      {shifts.map(({ shift, i }, order) => (
                        <div
                          key={i}
                          className="mt-1.5 mb-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-1.5 sm:gap-2"
                        >
                          <Input
                            aria-label={`Início: ${day}, turno ${order + 1}`}
                            required
                            inputMode="numeric"
                            maxLength={5}
                            placeholder="HH:MM"
                            value={shift.opens}
                            onChange={(e) =>
                              change(i, { opens: e.target.value })
                            }
                          />
                          <span
                            aria-hidden="true"
                            className="text-muted-foreground"
                          >
                            até
                          </span>
                          <Input
                            aria-label={`Fim: ${day}, turno ${order + 1} (HH:MM)`}
                            required
                            inputMode="numeric"
                            maxLength={5}
                            placeholder="HH:MM"
                            value={shift.closes}
                            onChange={(e) =>
                              change(i, { closes: e.target.value })
                            }
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remover: ${day}, turno ${order + 1}`}
                            onClick={() =>
                              setDraft((state) => ({
                                ...state,
                                shifts: state.shifts.filter((_, j) => i !== j),
                              }))
                            }
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="bg-popover border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            {status && (
              <p role="alert" className="text-destructive mb-2 text-xs">
                {status}
              </p>
            )}
            <p className="text-muted-foreground mb-2 text-xs">
              Reservas existentes não serão alteradas.
            </p>
            <div className="flex justify-end gap-2">
              <SheetClose
                render={
                  <Button type="button" variant="outline" disabled={saving} />
                }
              >
                Cancelar
              </SheetClose>
              <Button type="submit" disabled={saving}>
                {saving ? 'Salvando…' : 'Salvar expediente'}
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Calendar() {
  const [date, setDate] = useState('');
  const [professional, setProfessional] = useState('');
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    scope?: string;
    data?: Week;
    error?: string;
  }>();
  const scope = `${professional}/${date}`;
  const key = `${scope}/${version}`;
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
        return { key, scope, data: (await response.json()) as Week };
      })
      .then((value) => {
        if (!abort.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setResult({ key, error: 'Não foi possível carregar a Agenda.' });
      });
    return () => abort.abort();
  }, [date, professional, key, scope]);
  const week = result?.scope === scope && result.data ? result.data : undefined;
  const error = result?.key === key ? result.error : undefined;
  const start = week ? civilDate(week.week) : null;
  const days = useMemo(() => {
    if (!week || start === null) return [];
    const formatTime = new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: week.timeZone,
    }).format;
    const dates = Array.from({ length: 8 }, (_, i) => addDays(start, i));
    const boundaries = dates.map((day) => dayBoundary(day, week.timeZone));
    const reservations = week.reservations.map((slot) => ({
      ...slot,
      start: Date.parse(slot.starts_at),
      end: Date.parse(slot.ends_at),
    }));
    return dates.slice(0, 7).map((day, i) => ({
      day,
      shifts: week.policy?.shifts.filter((shift) => shift.day === isoDay(day)),
      bookings: reservations
        .filter(
          (slot) => slot.start < boundaries[i + 1] && slot.end > boundaries[i]
        )
        .map((slot) => ({
          id: slot.id,
          from: slot.start < boundaries[i] ? '00:00' : formatTime(slot.start),
          to: slot.end >= boundaries[i + 1] ? '24:00' : formatTime(slot.end),
        })),
    }));
  }, [start, week]);
  function navigate(ms: number | '') {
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
              <PolicyEditor
                key={week.selected}
                week={week}
                refreshing={result?.key !== key}
                onSaved={() => {
                  toast.success('Expediente salvo.');
                  refresh((value) => value + 1);
                }}
              />
            )}
          </div>
          <p className="text-muted-foreground text-sm">
            Agenda interna · {week.timeZone}
            {week.policy
              ? ` · Duração padrão: ${week.policy.durationMinutes} min`
              : ' · Expediente ainda não configurado'}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {days.map(({ day, shifts, bookings }, i) => {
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
                      {slot.from}–{slot.to}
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
  const { accountId, user, accountRole, accountStatus } = useAuth();
  if (accountStatus === 'loading') {
    return (
      <p role="status" className="text-muted-foreground">
        Carregando Agenda…
      </p>
    );
  }
  return <Calendar key={`${user?.id}/${accountId}/${accountRole}`} />;
}
