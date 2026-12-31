/-!
# Which agents survive redelivery?

The town delivers at least once, so an agent may handle one message many times: a duplicate
arrives, a lease expires, a process restarts with no memory. A model may answer differently
each time. This file proves exactly which agents are safe anyway, and how to make any agent safe.

A `Plan` is everything one handling sends, at most one message per slot. `Agents` says which
plans an agent might choose on reading a message: a script has one, a model has many. A message
is named by the message it answers plus its slot, and the town keeps the first one accepted
under each name.

* `safe_iff_whole`: a network is safe exactly when mixing pieces of an agent's possible plans
  never makes something it could not have planned in one go.
* `script_safe`, `one_reply_safe`: a script is safe, and so is a model that sends one reply.
* `freshIds_unsafe`, `replanning_unsafe`: a random message ID and a model that plans again after
  a crash break this in the same way.
* `commit_safe`, `commit_faithful`: recording each plan as one message before acting on it makes
  every network safe and changes nothing else. Durable-execution engines work this way;
  `safe_iff_whole` says which agents need it.

Not modelled: decisions that wait for a timeout or for several messages, and liveness.
Check it with `lean docs/proofs/Redelivery.lean` (Lean 4, no dependencies).
-/

namespace Redelivery

abbrev Plan (Slot Msg : Type) := Slot → Option Msg
abbrev Agents (Slot Msg : Type) := Msg → Plan Slot Msg → Prop
abbrev Log (Slot Msg : Type) := List Slot → Option Msg

variable {Slot Msg : Type} [DecidableEq Slot] {agents : Agents Slot Msg}

/-- Accept a message. The first one under a name wins. -/
def Log.accept (log : Log Slot Msg) (name : List Slot) (msg : Msg) : Log Slot Msg :=
  fun n => if n = name then (log n).or (some msg) else log n

/-- Every run, faults included. Any accepted message may be handled again, at any time, under
another plan, and the handler may die after any send. Crashes, duplicates, reordering, lost
messages and lost memory are all this one rule. -/
inductive Run (agents : Agents Slot Msg) (task : Msg) : Log Slot Msg → Prop
  | start : Run agents task (Log.accept (fun _ => none) [] task)
  | send {log name msg plan slot reply} : Run agents task log → log name = some msg →
      agents msg plan → plan slot = some reply → Run agents task (log.accept (slot :: name) reply)

/-- The run without faults: each message is handled once, by the plan `choice` picks. -/
def once (choice : List Slot → Msg → Plan Slot Msg) (task : Msg) : Log Slot Msg
  | [] => some task
  | slot :: name => (once choice task name).bind fun msg => choice name msg slot

/-- Whatever the faults, some run without faults explains everything that was accepted. -/
def Safe (agents : Agents Slot Msg) : Prop :=
  ∀ task log, Run agents task log → ∃ choice, (∀ name msg, agents msg (choice name msg)) ∧
    ∀ name msg, log name = some msg → once choice task name = some msg

/-- Any finite mix of pieces of an agent's possible plans fits inside one possible plan. -/
def Whole (agents : Agents Slot Msg) : Prop :=
  ∀ msg (mix : Plan Slot Msg), (∃ slots : List Slot, ∀ s, mix s ≠ none → s ∈ slots) →
    (∀ s r, mix s = some r → ∃ plan, agents msg plan ∧ plan s = some r) →
    ∃ plan, agents msg plan ∧ ∀ s r, mix s = some r → plan s = some r

private theorem Run.sound {task log} (run : Run agents task log) :
    log [] = some task ∧ (∃ names : List (List Slot), ∀ n, log n ≠ none → n ∈ names) ∧
    ∀ s name r, log (s :: name) = some r →
      ∃ msg plan, log name = some msg ∧ agents msg plan ∧ plan s = some r := by
  induction run with
  | start => exact ⟨rfl, ⟨[[]], by simp [Log.accept]⟩, by simp [Log.accept]⟩
  | @send log name msg plan slot reply _ known may sends ih =>
    obtain ⟨root, ⟨names, fin⟩, parent⟩ := ih
    have keep : ∀ {n m}, log n = some m → log.accept (slot :: name) reply n = some m := by
      intro n m h; simp [Log.accept, h]
    refine ⟨keep root, ⟨(slot :: name) :: names, fun n h => ?_⟩, fun s n r h => ?_⟩
    · by_cases eq : n = slot :: name
      · simp [eq]
      · exact List.mem_cons_of_mem _ (fin n (by simpa [Log.accept, eq] using h))
    · cases old : log (s :: n) with
      | some r' =>
        obtain ⟨m, p, hm, hp⟩ := parent s n r' old
        exact ⟨m, p, keep hm, by rwa [← (keep old).symm.trans h |> Option.some.inj]⟩
      | none =>
        by_cases eq : s :: n = slot :: name
        · obtain ⟨rfl, rfl⟩ := List.cons.inj eq
          simp [Log.accept, old] at h
          exact ⟨msg, plan, keep known, may, h ▸ sends⟩
        · simp [Log.accept, eq, old] at h

theorem safe_of_whole (whole : Whole agents) : Safe agents := by
  intro task log run
  obtain ⟨root, ⟨names, fin⟩, parent⟩ := run.sound
  have pick : ∀ name msg, ∃ plan, agents msg plan ∧
      (log name = some msg → ∀ s r, log (s :: name) = some r → plan s = some r) := by
    intro name msg
    by_cases known : log name = some msg
    · obtain ⟨plan, may, fits⟩ := whole msg (fun s => log (s :: name))
        ⟨names.flatten, fun s h => List.mem_flatten.mpr ⟨_, fin _ h, by simp⟩⟩
        (fun s r h => by
          obtain ⟨m, plan, hm, hp⟩ := parent s name r h
          exact ⟨plan, Option.some.inj (hm.symm.trans known) ▸ hp⟩)
      exact ⟨plan, may, fun _ => fits⟩
    · obtain ⟨plan, may, _⟩ := whole msg (fun _ => none) ⟨[], by simp⟩ (by simp)
      exact ⟨plan, may, fun h => absurd h known⟩
  obtain ⟨choice, ok⟩ := Classical.skolem.mp fun name => Classical.skolem.mp (pick name)
  refine ⟨choice, fun name msg => (ok name msg).1, fun name => ?_⟩
  induction name with
  | nil => intro msg h; exact root.symm.trans h
  | cons s name ih =>
    intro r h
    obtain ⟨m, _, hm, _⟩ := parent s name r h
    simp [once, ih m hm, (ok name m).2 hm s r h]

theorem whole_of_safe (safe : Safe agents) : Whole agents := by
  intro msg mix ⟨slots, fin⟩ pieces
  have replay : ∀ slots : List Slot, ∃ log, Run agents msg log ∧ log [] = some msg ∧
      ∀ s, log [s] = if s ∈ slots then mix s else none := by
    intro slots
    induction slots with
    | nil => exact ⟨_, .start, rfl, by simp [Log.accept]⟩
    | cons a rest ih =>
      obtain ⟨log, run, root, sent⟩ := ih
      cases piece : mix a with
      | none =>
        refine ⟨log, run, root, fun s => ?_⟩
        by_cases eq : s = a <;> simp [sent, eq, piece]
      | some r =>
        obtain ⟨plan, may, sends⟩ := pieces a r piece
        refine ⟨_, run.send root may sends, by simp [Log.accept, root], fun s => ?_⟩
        by_cases eq : s = a <;> simp [Log.accept, sent, eq, piece]
        split <;> rfl
  obtain ⟨log, run, _, sent⟩ := replay slots
  obtain ⟨choice, may, explains⟩ := safe msg log run
  refine ⟨choice [] msg, may [] msg, fun s r h => ?_⟩
  have : log [s] = some r := by simp [sent, fin s (by simp [h]), h]
  simpa [once] using explains [s] r this

/-- The exact line between networks that survive redelivery and networks that do not. -/
theorem safe_iff_whole : Safe agents ↔ Whole agents := ⟨whole_of_safe, safe_of_whole⟩

/-- A script is safe: there is only one plan to choose. -/
theorem script_safe (some_plan : ∀ msg, ∃ plan, agents msg plan)
    (one : ∀ msg p q, agents msg p → agents msg q → p = q) : Safe agents := by
  refine safe_of_whole fun msg _ _ pieces => ?_
  obtain ⟨plan, may⟩ := some_plan msg
  refine ⟨plan, may, fun s r h => ?_⟩
  obtain ⟨p, hp, sends⟩ := pieces s r h
  exact one msg plan p may hp ▸ sends

/-- A model that only ever replies under one fixed name is safe, whatever it says. -/
theorem one_reply_safe (some_plan : ∀ msg, ∃ plan, agents msg plan) (slot : Slot)
    (one : ∀ msg plan s, agents msg plan → plan s ≠ none → s = slot) : Safe agents := by
  refine safe_of_whole fun msg mix _ pieces => ?_
  have only : ∀ s r, mix s = some r → s = slot := fun s r h => by
    obtain ⟨p, hp, sends⟩ := pieces s r h
    exact one msg p s hp (by simp [sends])
  cases said : mix slot with
  | none =>
    obtain ⟨plan, may⟩ := some_plan msg
    exact ⟨plan, may, fun s r h => by simp [only s r h ▸ h] at said⟩
  | some r =>
    obtain ⟨plan, may, sends⟩ := pieces slot r said
    refine ⟨plan, may, fun s r' h => ?_⟩
    obtain rfl := only s r' h
    exact sends.trans (said.symm.trans h)

/-- Two agents that are not safe, for the same reason. The first answers under a random ID.
The second books a flight and a hotel, and may change its mind about the city. -/
def freshIds : Agents Nat Unit := fun _ plan => ∃ id, plan = fun s => if s = id then some () else none
def replanning : Agents Bool String := fun _ plan => ∃ city, plan = fun _ => some city

theorem freshIds_unsafe : ¬ Safe freshIds := fun safe => by
  obtain ⟨_, ⟨id, rfl⟩, both⟩ := whole_of_safe safe () (fun s => if s < 2 then some () else none)
    ⟨[0, 1], by simp; omega⟩ (fun s _ _ => ⟨_, ⟨s, rfl⟩, by simp⟩)
  have h0 := both 0 () rfl
  have h1 := both 1 () rfl
  simp at h0 h1
  omega

theorem replanning_unsafe : ¬ Safe replanning := fun safe => by
  obtain ⟨_, ⟨city, rfl⟩, both⟩ := whole_of_safe safe "book a trip"
    (fun flight => some (if flight then "Paris" else "Rome"))
    ⟨[true, false], by simp⟩ (fun _ r h => ⟨_, ⟨r, rfl⟩, rfl⟩)
  have flight := both true _ rfl
  have hotel := both false _ rfl
  simp_all

/-- Decide, then act. Reading a message only records a plan, in the slot `none`. Reading a
recorded plan sends it. -/
def commit (agents : Agents Slot Msg) : Agents (Option Slot) (Msg ⊕ Plan Slot Msg)
  | .inl msg, out => ∃ plan, agents msg plan ∧ out = fun s => if s = none then some (.inr plan) else none
  | .inr plan, out => out = fun s => s.bind fun s => (plan s).map .inl

/-- However unpredictable its agents, a network that decides before it acts is safe. -/
theorem commit_safe (some_plan : ∀ msg, ∃ plan, agents msg plan) : Safe (commit agents) := by
  refine safe_of_whole fun msg mix _ pieces => ?_
  cases msg with
  | inr plan =>
    refine ⟨_, rfl, fun s r h => ?_⟩
    obtain ⟨_, rfl, sends⟩ := pieces s r h
    exact sends
  | inl msg =>
    cases decided : mix none with
    | some r =>
      obtain ⟨p, may, sends⟩ := pieces none r decided
      refine ⟨p, may, fun s r' h => ?_⟩
      obtain ⟨_, ⟨_, _, rfl⟩, sends'⟩ := pieces s r' h
      cases s with
      | none => exact Option.some.inj (decided.symm.trans h) ▸ sends
      | some _ => simp at sends'
    | none =>
      obtain ⟨plan, may⟩ := some_plan msg
      refine ⟨_, ⟨plan, may, rfl⟩, fun s r h => ?_⟩
      obtain ⟨_, ⟨_, _, rfl⟩, sends⟩ := pieces s r h
      cases s <;> simp_all

omit [DecidableEq Slot] in
/-- Deciding first loses nothing: every fault-free run still happens, one step longer per hop. -/
theorem commit_faithful (choice : List Slot → Msg → Plan Slot Msg)
    (may : ∀ name msg, agents msg (choice name msg)) (task : Msg) :
    ∃ choice', (∀ name msg, commit agents msg (choice' name msg)) ∧ ∀ name,
      once choice' (.inl task) (name.flatMap fun s => [some s, none]) =
        (once choice task name).map .inl := by
  refine ⟨fun name msg => match msg with
    | .inl msg => fun s => if s = none then some (.inr (choice (name.filterMap id) msg)) else none
    | .inr plan => fun s => s.bind fun s => (plan s).map .inl, ?_, fun name => ?_⟩
  · rintro name (msg | plan)
    · exact ⟨_, may _ _, rfl⟩
    · rfl
  · induction name with
    | nil => rfl
    | cons s name ih =>
      have strip : (name.flatMap fun s => [some s, none]).filterMap id = name := by
        clear ih; induction name <;> simp_all
      simp only [List.flatMap_cons, List.cons_append, List.nil_append, once, ih]
      cases once choice task name <;> simp [strip]

end Redelivery
