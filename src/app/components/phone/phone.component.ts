import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { ProgressService, PROPERTIES, type SaveGame } from '../../services/progress.service';
import type { MissionDef } from '../../game/missions';
import { WEAPONS, type Arsenal } from '../../game/weapons';
import { BODY_CHOICES } from '../../game/graphics/ped-avatars';
import { CAR_CATALOG } from '../../game/cars';

const priceOf = (c: (typeof CAR_CATALOG)[number]): number => Math.max(800, Math.round(((c.spec.engineMaxPowerKw ?? 80) * 70 + (c.spec.massKg ?? 1200) * 1.5) / 50) * 50);

type App = 'home' | 'shop' | 'jobs' | 'gps' | 'bank' | 'stats' | 'saves' | 'cars' | 'estate' | 'feed' | 'style';
const PLACES: [string, string][] = [['manzini', 'Manzini CBD'], ['fairview', 'Fairview'], ['ngwane_park', 'Ngwane Park'], ['moneni', 'Moneni'], ['matsapha', 'Matsapha'], ['kwaluseni', 'Kwaluseni'], ['airport', 'Airport']];

/** The in-game phone (M9 v1): jobs (missions), GPS to places, bank, stats, save / load slots. */
@Component({
  selector: 'app-phone',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-40" (click)="closed.emit()">
      <div class="absolute right-24 bottom-6 max-sm:right-3 w-[280px] h-[520px] max-h-[85vh] rounded-[2rem] bg-zinc-950/95 border-4 border-zinc-700 shadow-2xl text-white flex flex-col overflow-hidden" (click)="$event.stopPropagation()">
        <div class="flex justify-between px-5 pt-3 text-[11px] text-zinc-400 font-mono"><span>MTN·SZ</span><span>E{{ progress.cash() }}</span></div>
        <div class="flex items-center gap-2 px-4 py-2 border-b border-white/10">
          @if (app() !== 'home') { <button class="text-amber-300 text-sm" (click)="app.set('home')">‹ Back</button> }
          <div class="font-black tracking-widest text-sm uppercase flex-1 text-center">{{ app() === 'home' ? 'iSheshaPhone' : app() }}</div>
          <button class="text-zinc-400" (click)="closed.emit()">✕</button>
        </div>
        <div class="flex-1 overflow-y-auto p-4 text-sm space-y-2">
          @switch (app()) {
            @case ('home') {
              <div class="grid grid-cols-3 gap-3">
                @for (a of apps; track a[0]) {
                  <button class="aspect-square rounded-2xl bg-zinc-800 hover:bg-zinc-700 flex flex-col items-center justify-center gap-1" (click)="app.set(a[0])"><span class="text-2xl">{{ a[1] }}</span><span class="text-[10px] uppercase tracking-wider">{{ a[0] }}</span></button>
                }
              </div>
            }
            @case ('jobs') {
              @for (m of missions(); track m.id) {
                <div class="rounded-xl bg-zinc-800 p-3"><div class="font-bold">{{ m.name }} <span class="text-emerald-300 font-mono">E{{ m.reward }}</span></div><div class="text-xs text-zinc-400 mb-2">{{ m.giver }} · {{ m.brief }}</div>
                  <button class="text-xs rounded-lg bg-amber-400 text-black px-3 py-1 font-bold" (click)="gpsTo.emit(m.id)">Mark on GPS</button></div>
              } @empty { <div class="text-zinc-400">No jobs right now. You have done them all, sir.</div> }
            }
            @case ('shop') {
              <div class="text-[11px] text-zinc-400">Ammu-Nation Manzini · delivered to your pockets</div>
              @for (w of guns; track w.id) {
                @if (arsenal(); as ar) {
                  <div class="rounded-xl bg-zinc-800 p-3 flex items-center gap-2">
                    <div class="flex-1"><div class="font-bold">{{ w.name }}</div><div class="text-[11px] text-zinc-400">{{ ar.data[w.id].own ? ('Owned · ' + ar.data[w.id].mag + '/' + ar.data[w.id].res) : ('E' + w.price) }}</div></div>
                    @if (!ar.data[w.id].own) { <button class="text-xs rounded-lg bg-amber-400 text-black px-3 py-1 font-bold" (click)="buy(w.id, true)">Buy</button> }
                    @else if (w.ammoPrice) { <button class="text-xs rounded-lg bg-zinc-600 px-3 py-1 font-bold" (click)="buy(w.id, false)">Ammo E{{ w.ammoPrice }}</button> }
                  </div>
                }
              }
              <div class="rounded-xl bg-zinc-800 p-3 flex items-center gap-2"><div class="flex-1"><div class="font-bold">Mechanic</div><div class="text-[11px] text-zinc-400">Panel beating + engine, E8 per % damage</div></div><button class="text-xs rounded-lg bg-amber-400 text-black px-3 py-1 font-bold" (click)="repair.emit()">Repair</button></div>
              @if (msg()) { <div class="text-xs text-amber-300">{{ msg() }}</div> }
            }
            @case ('cars') {
              <div class="text-[11px] text-zinc-400">Sheshaville Motors · the car is delivered to you at once</div>
              @for (c of dealer; track c.id) {
                <div class="rounded-xl bg-zinc-800 p-2 flex items-center gap-2">
                  <div class="flex-1 min-w-0"><div class="font-bold truncate">{{ c.name }}</div><div class="text-[11px] text-zinc-400">{{ c.cls }} · {{ owns(c.id) ? 'Owned' : 'E' + price(c) }}</div></div>
                  @if (owns(c.id)) { <button class="text-xs rounded-lg bg-zinc-600 px-3 py-1 font-bold" (click)="drive.emit(c.id)">Drive</button> }
                  @else { <button class="text-xs rounded-lg bg-amber-400 text-black px-3 py-1 font-bold" (click)="buyCar(c.id)">Buy</button> }
                </div>
              }
              @if (msg()) { <div class="text-xs text-amber-300">{{ msg() }}</div> }
            }
            @case ('style') {
              <div class="text-[11px] text-zinc-400">V-Me creator · body and skin free, barber E50, clothes E150</div>
              <div class="text-xs text-zinc-300">Body</div><div class="flex flex-wrap gap-1">@for (b of bodies; track b) { <button class="text-[11px] rounded-lg px-2 py-1 font-bold" [class.bg-amber-400]="progress.look.base === b" [class.text-black]="progress.look.base === b" [class.bg-zinc-700]="progress.look.base !== b" (click)="look('base', b, 0)">{{ b.replace('-', ' ') }}</button> }</div>
              <div class="text-xs text-zinc-300">Skin</div><div class="flex flex-wrap gap-1">@for (c of skins; track c) { <button class="w-7 h-7 rounded-full border-2" [style.background]="c" [class.border-white]="progress.look.skin === c" [class.border-transparent]="progress.look.skin !== c" (click)="look('skin', c, 0)"></button> }</div>
              <div class="text-xs text-zinc-300">Hair · E50</div><div class="flex flex-wrap gap-1">@for (c of hairs; track c) { <button class="w-7 h-7 rounded-full border-2" [style.background]="c" [class.border-white]="progress.look.hair === c" [class.border-transparent]="progress.look.hair !== c" (click)="look('hair', c, 50)"></button> }</div>
              <div class="text-xs text-zinc-300">Clothes · E150</div><div class="flex flex-wrap gap-1">@for (c of clothes; track c) { <button class="w-7 h-7 rounded-full border-2" [style.background]="c" [class.border-white]="progress.look.clothes === c" [class.border-transparent]="progress.look.clothes !== c" (click)="look('clothes', c, 150)"></button> }</div>
              @if (msg()) { <div class="text-xs text-amber-300">{{ msg() }}</div> }
            }
            @case ('estate') {
              <div class="text-[11px] text-zinc-400">Properties pay rent into your bank every minute.</div>
              @for (q of props; track q.id) {
                <div class="rounded-xl bg-zinc-800 p-3 flex items-center gap-2">
                  <div class="flex-1"><div class="font-bold">{{ q.name }}</div><div class="text-[11px] text-zinc-400">{{ progress.props.includes(q.id) ? 'Owned' : 'E' + q.price }} · {{ q.rent ? 'rent E' + q.rent + '/min' : 'safe house' }}</div></div>
                  @if (!progress.props.includes(q.id)) { <button class="text-xs rounded-lg bg-amber-400 text-black px-3 py-1 font-bold" (click)="buyProp(q.id)">Buy</button> }
                </div>
              }
              @if (msg()) { <div class="text-xs text-amber-300">{{ msg() }}</div> }
            }
            @case ('feed') {
              @for (f of feed(); track $index) { <div class="rounded-xl bg-zinc-800 p-3 text-xs"><span class="font-bold text-amber-300">{{ f[0] }}</span> {{ f[1] }}</div> } @empty { <div class="text-zinc-400">Quiet timeline. Go make some noise.</div> }
            }
            @case ('gps') {
              @for (p of places; track p[0]) { <button class="w-full text-left rounded-xl bg-zinc-800 hover:bg-zinc-700 px-3 py-2" (click)="gpsTo.emit('@' + p[0])">{{ p[1] }}</button> }
            }
            @case ('bank') {
              <div class="rounded-xl bg-zinc-800 p-3"><div class="text-xs text-zinc-400">Cash (lost to hospital bills)</div><div class="text-2xl font-mono">E{{ progress.cash() }}</div></div>
              <div class="rounded-xl bg-zinc-800 p-3"><div class="text-xs text-zinc-400">Standard Bank account (safe)</div><div class="text-2xl font-mono">E{{ progress.bank() }}</div></div>
              <div class="flex gap-2"><button class="flex-1 rounded-lg bg-emerald-500 text-black font-bold py-2" (click)="progress.deposit(progress.cash())">Deposit all</button>
                <button class="flex-1 rounded-lg bg-zinc-700 font-bold py-2" (click)="withdraw(500)">Withdraw 500</button></div>
            }
            @case ('stats') {
              @for (s of stats(); track s[0]) { <div class="flex justify-between border-b border-white/5 py-1"><span class="text-zinc-400 capitalize">{{ s[0] }}</span><span class="font-mono">{{ s[1] }}</span></div> } @empty { <div class="text-zinc-400">Nothing yet.</div> }
            }
            @case ('saves') {
              @if (!progress.autosave()) { <div class="text-xs text-amber-300">Autosave is off: save here, or at a home you own (press O inside).</div> }
              @for (g of slots(); track $index) {
                <div class="rounded-xl bg-zinc-800 p-3">
                  <div class="flex items-center justify-between"><div class="font-bold">{{ $index === 0 ? 'Autosave slot' : 'Slot ' + $index }}</div>
                    @if ($index === 0) { <button class="text-xs rounded-lg px-3 py-1 font-bold" [class.bg-emerald-500]="progress.autosave()" [class.text-black]="progress.autosave()" [class.bg-zinc-600]="!progress.autosave()" (click)="progress.setAutosave(!progress.autosave())" [attr.aria-pressed]="progress.autosave()">Autosave {{ progress.autosave() ? 'ON' : 'OFF' }}</button> }</div>
                  <div class="text-xs text-zinc-400">{{ g ? (when(g) + ' · E' + g.cash) : 'Empty' }}</div>
                  <div class="flex gap-2 mt-2">
                    <button class="text-xs rounded-lg bg-amber-400 text-black px-3 py-1 font-bold" (click)="progress.save($index); refresh()">{{ $index === 0 ? 'Save now' : 'Save' }}</button>
                    @if (g) { <button class="text-xs rounded-lg bg-zinc-600 px-3 py-1 font-bold" (click)="load.emit($index)">Load</button> }
                  </div>
                </div>
              }
            }
          }
        </div>
      </div>
    </div>
  `,
})
export class PhoneComponent {
  readonly openTo = input<string>('home');
  ngOnInit(): void { const a = this.openTo() as App; if (a !== 'home') this.app.set(a); }
  progress = inject(ProgressService);
  missions = input<MissionDef[]>([]);
  arsenal = input<Arsenal | null>(null);
  readonly guns = WEAPONS.filter((w) => !w.melee);
  readonly msg = signal('');
  closed = output<void>();
  /** a mission id, or '@place' */
  gpsTo = output<string>();
  load = output<number>();
  repair = output<void>();
  drive = output<string>();
  styled = output<void>();
  readonly bodies = BODY_CHOICES;
  readonly skins = ['#f1c9a5', '#d9a273', '#a86b44', '#7a4a32', '#5a3523', '#3b2318'];
  readonly hairs = ['#0e0b0a', '#2b1a12', '#5a3a22', '#b8892c', '#bdbdbd', '#8a2a2a', '#2a3a8a'];
  readonly clothes = ['#c9783a', '#f4f1ea', '#1e5bb8', '#0e8a4a', '#d7261e', '#f2a900', '#6a2c91', '#18161c'];
  look(k: 'base' | 'skin' | 'hair' | 'clothes', v: string, price: number): void {
    if (this.progress.look[k] === v) return;
    if (price && this.progress.cash() + this.progress.bank() < price) { this.msg.set('Not enough money.'); return; }
    if (price) this.progress.pay(-price, 'style');
    this.progress.look = { ...this.progress.look, [k]: v }; this.msg.set(price ? `Done. E${price}.` : 'Done.'); this.styled.emit();
  }
  readonly props = PROPERTIES;
  buyProp(id: string): void {
    const q = PROPERTIES.find((x) => x.id === id); if (!q || this.progress.props.includes(id)) return;
    if (this.progress.cash() + this.progress.bank() < q.price) { this.msg.set('Not enough money.'); return; }
    this.progress.pay(-q.price, 'estate'); this.progress.props = [...this.progress.props, id]; this.progress.count('properties'); this.msg.set(`${q.name} is yours.`);
  }
  /** Social feed (V-Me style): lines generated from your lifetime stats. */
  feed(): [string, string][] {
    const s = this.progress.stats, out: [string, string][] = [];
    if (s['missions']) out.push(['@SheshaDaily', `Local driver finishes ${s['missions']} job(s) for the family. Respect.`]);
    if (s['busted']) out.push(['@RoyalPolice', `${s['busted']} arrest(s) logged. Drive safe, citizens.`]);
    if (s['wasted']) out.push(['@ManziniHospital', `${s['wasted']} visit(s) from one very reckless customer.`]);
    if (s['cars-bought']) out.push(['@SheshaMotors', `New owner collects wheel number ${s['cars-bought']}. Congratulations!`]);
    if (s['properties']) out.push(['@EswatiniEstate', `${s['properties']} new landlord in the kingdom.`]);
    if (s['purchases']) out.push(['@AmmuManzini', `Thanks for the ${s['purchases']} purchase(s). No refunds.`]);
    return out;
  }
  readonly dealer = CAR_CATALOG.filter((c) => c.paintable !== false && c.cls !== 'Kart').slice(0, 40);
  price = priceOf;
  owns(id: string): boolean { return this.progress.owned.includes(id) || id === 'race'; }
  buyCar(id: string): void {
    const c = CAR_CATALOG.find((x) => x.id === id); if (!c) return; const p = priceOf(c);
    if (this.progress.cash() + this.progress.bank() < p) { this.msg.set('Not enough money.'); return; }
    this.progress.pay(-p, 'dealer');
    this.progress.owned = [...this.progress.owned, id]; this.progress.count('cars-bought'); this.msg.set(`${c.name} bought.`); this.drive.emit(id);
  }
  readonly app = signal<App>('home');
  readonly apps: [App, string][] = [['style', '💈'], ['cars', '🚗'], ['estate', '🏠'], ['feed', '📱'], ['shop', '🔫'], ['jobs', '💼'], ['gps', '🧭'], ['bank', '🏦'], ['stats', '📊'], ['saves', '💾']];
  readonly places = PLACES;
  readonly slots = signal<(SaveGame | null)[]>(this.progress.slots());
  refresh(): void { this.slots.set(this.progress.slots()); }
  stats(): [string, number][] { return Object.entries(this.progress.stats).filter(([k]) => !k.startsWith('debt')).map(([k, v]) => [k.replace('-', ' '), v]); }
  when(g: SaveGame): string { return new Date(g.at).toLocaleString(); }
  buy(id: string, gun: boolean): void {
    const ar = this.arsenal(), i = WEAPONS.findIndex((w) => w.id === id); if (!ar || i < 0) return; const w = WEAPONS[i];
    const price = gun ? w.price : w.ammoPrice, total = this.progress.cash() + this.progress.bank();
    if (total < price) { this.msg.set('Not enough money.'); return; }
    if (!gun && !ar.buyAmmo(i)) { this.msg.set('Ammo full.'); return; }
    this.progress.pay(-price, 'shop'); if (gun) ar.buy(i); this.progress.count('purchases'); this.msg.set(gun ? `${w.name} bought.` : 'Ammo bought.');
  }
  withdraw(n: number): void { const k = Math.min(n, this.progress.bank()); this.progress.bank.update((b) => b - k); this.progress.cash.update((c) => c + k); }
}
