import { Component, DestroyRef, ViewChild, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest, firstValueFrom, switchMap } from 'rxjs';
import { map, shareReplay, startWith } from 'rxjs/operators';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MAT_SNACK_BAR_DATA, MatSnackBar, MatSnackBarModule, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { AuthService } from '../../services/auth.service';
import { WorkspaceService } from '../../services/workspace.service';
import { ChartComponent } from '../chart/chart.component';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog.component';
import { ShareDialogComponent } from '../share-dialog/share-dialog.component';
import { CommentDialogComponent } from '../comment-dialog/comment-dialog.component';
import { ChangeHistoryComponent } from '../change-history/change-history.component';
import { FooterComponent } from '../footer/footer.component';
import { LabelDialogComponent } from '../label-dialog/label-dialog.component';
import { TextEditDialogComponent } from '../text-edit-dialog/text-edit-dialog.component';
import {
  Category, ChangeEvent, ChangeType, LabelProgress, Workspace,
  categoriesToText, labelColorIn, labelNameLower, labelNameOf, labelOrder,
  labelSummary, listItems, normalizeLabel, paletteColor, sectionProgress,
  textToCategories,
} from '../../models/counter.model';

/** En rad i checklistan — antingen en punkt eller en rubrik med sin delsumma. */
interface ListRow {
  category: Category;
  isSection: boolean;
  checked: number;
  total: number;
  collapsed: boolean;
  showDivider: boolean;
}

@Component({
  selector: 'app-comment-snackbar',
  standalone: true,
  imports: [],
  template: `
    <span class="snack-msg">{{ data.message }}</span>
    <span class="snack-actions">
      <button class="snack-btn" (click)="comment()">Kommentera?</button>
      <button class="snack-btn snack-dismiss" (click)="ref.dismiss()" aria-label="Stäng">✕</button>
    </span>
  `,
  styles: [`:host { display:flex; align-items:center; justify-content:space-between; width:100%; gap:8px; box-sizing:border-box; }
    .snack-msg { flex:1; font-size:14px; }
    .snack-actions { display:flex; align-items:center; flex-shrink:0; gap:2px; }
    .snack-btn { background:none; border:none; color:inherit; cursor:pointer; font-size:14px; font-weight:500; letter-spacing:.04em; text-transform:uppercase; padding:0 8px; line-height:1; font-family:inherit; }
    .snack-dismiss { font-size:16px; text-transform:none; letter-spacing:0; padding:0 4px; opacity:0.7; }`]
})
export class CommentSnackbarComponent {
  readonly data = inject<{ message: string; onComment: () => void }>(MAT_SNACK_BAR_DATA);
  readonly ref = inject(MatSnackBarRef);

  comment(): void {
    this.ref.dismiss();
    this.data.onComment();
  }
}

@Component({
  selector: 'app-main',
  imports: [
    AsyncPipe,
    FormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatDividerModule,
    MatCheckboxModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSnackBarModule,
    MatFormFieldModule,
    MatInputModule,
    DragDropModule,
    ChartComponent,
    ChangeHistoryComponent,
    FooterComponent,
  ],
  templateUrl: './main.component.html',
  styleUrl: './main.component.scss'
})
export class MainComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly workspaceService = inject(WorkspaceService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(ChartComponent) private chartComponent?: ChartComponent;

  constructor() {
    const timer = setInterval(() => {}, 60_000);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.snackBar.dismiss();
    });
  }

  showExampleHint = false;
  hideChecked = false;

  readonly HIDE_CHECKED_THRESHOLD = 5;

  /** Punkterna utan rubrikrader. */
  items(categories: Category[]): Category[] {
    return listItems(categories);
  }

  // ─── Rubriker / grupper ─────────────────────────────────

  private collapsedForId: string | null = null;
  private collapsedIds = new Set<string>();

  /** Ihopfällda rubriker är en vy-inställning per enhet, inte data — därför localStorage. */
  private get collapsed(): Set<string> {
    const id = this.workspaceId;
    if (this.collapsedForId !== id) {
      this.collapsedForId = id;
      this.collapsedIds = this.readCollapsed(id);
    }
    return this.collapsedIds;
  }

  private readCollapsed(workspaceId: string): Set<string> {
    try {
      const raw = localStorage.getItem(`collapsed_${workspaceId}`);
      return new Set(raw ? JSON.parse(raw) as string[] : []);
    } catch {
      return new Set();
    }
  }

  private writeCollapsed(): void {
    try {
      localStorage.setItem(`collapsed_${this.workspaceId}`, JSON.stringify([...this.collapsedIds]));
    } catch {
      // localStorage kan vara blockerad (privat läge) — ihopfällt läge är inte kritiskt att spara.
    }
  }

  isCollapsed(sectionId: string): boolean {
    return this.collapsed.has(sectionId);
  }

  // ─── Kompakt läge ───────────────────────────────────────
  // Display density, så den sparas globalt och inte per workspace: sätt en
  // gång och alla långa listor följer med. Ihopfällda rubriker är per
  // workspace eftersom de refererar specifika rubrik-id:n.
  private compactLoaded = false;
  private compactValue = false;

  get compactView(): boolean {
    if (!this.compactLoaded) {
      this.compactLoaded = true;
      try {
        this.compactValue = localStorage.getItem('compactView') === '1';
      } catch {
        this.compactValue = false;
      }
    }
    return this.compactValue;
  }

  toggleCompact(): void {
    navigator.vibrate?.(10);
    this.compactValue = !this.compactView;
    try {
      localStorage.setItem('compactView', this.compactValue ? '1' : '0');
    } catch {
      // Privat läge kan blockera localStorage — läget gäller ändå för sessionen.
    }
  }

  toggleSection(sectionId: string): void {
    navigator.vibrate?.(10);
    const collapsed = this.collapsed;
    if (collapsed.has(sectionId)) collapsed.delete(sectionId);
    else collapsed.add(sectionId);
    this.writeCollapsed();
  }

  sectionProgress(categories: Category[], section: Category): { checked: number; total: number } {
    return sectionProgress(categories, section);
  }

  // ─── Etiketter ──────────────────────────────────────────

  /** Nyckeln för "utan etikett"-filtret. Normaliserade namn kan aldrig kollidera med den. */
  private readonly UNLABELLED = '__unlabelled__';

  /** Normaliserad etikett, `UNLABELLED`, eller null när inget filter är aktivt. */
  labelFilter: string | null = null;

  /** Färgen kommer ur etikettens plats i listan, inte ur namnet — se labelColorIn. */
  labelColor(categories: Category[], name: string): string {
    return labelColorIn(categories, name);
  }

  /** Vad etiketterna kallas i den här listan — listan får döpa dem själv. */
  labelName(workspace: Workspace): string {
    return labelNameOf(workspace);
  }

  labelNameLower(workspace: Workspace): string {
    return labelNameLower(workspace);
  }

  summary(categories: Category[]): { labels: LabelProgress[]; unlabelled: number } {
    return labelSummary(categories);
  }

  isFilteringOn(name: string): boolean {
    return this.labelFilter === normalizeLabel(name);
  }

  isFilteringUnlabelled(): boolean {
    return this.labelFilter === this.UNLABELLED;
  }

  toggleLabelFilter(name: string): void {
    const key = normalizeLabel(name);
    this.labelFilter = this.labelFilter === key ? null : key;
  }

  toggleUnlabelledFilter(): void {
    this.labelFilter = this.isFilteringUnlabelled() ? null : this.UNLABELLED;
  }

  async openLabelDialog(category: Category, workspace: Workspace): Promise<void> {
    const categories = workspace.categories;
    const result = await firstValueFrom(
      this.dialog.open(LabelDialogComponent, {
        data: {
          categoryName: category.name,
          current: category.label ?? null,
          // Färgen räknas ut här: dialogen känner inte listan, bara namnen.
          // Visas alfabetiskt för att vara lätt att skanna, medan färgen
          // fortsatt följer förekomstordningen.
          existing: labelOrder(categories)
            .map(name => ({ name, color: labelColorIn(categories, name) }))
            .sort((a, b) => a.name.localeCompare(b.name, 'sv')),
          labelName: labelNameOf(workspace),
        },
        width: '340px',
        maxWidth: '95vw',
      }).afterClosed()
    );
    if (result === null || result === undefined) return; // avbrutet
    const label = (result as string).trim();
    const updated = categories.map(c => {
      if (c.id !== category.id) return c;
      const next = { ...c };
      // Fältet tas bort helt istället för att sparas som tom sträng — Firestore
      // ska inte hålla skräpvärden som räkningen sedan måste sortera bort.
      if (label) next.label = label;
      else delete next.label;
      return next;
    });
    await this.workspaceService.updateCategories(this.workspaceId, updated);
  }

  visibleCategories(categories: Category[]): Category[] {
    // I redigeringsläget måste raderna ligga 1:1 mot arrayen — annars pekar drag-index fel.
    if (this.editMode) return categories;

    // Ett aktivt etikettfilter plattar tillfälligt ut strukturen: ihopfällda
    // rubriker åsidosätts, annars skulle sammanställningens siffror inte stämma
    // med det som syns. "Dölj klara" åsidosätts däremot INTE — det är en
    // uttrycklig inställning som står som aktiv i stripen, och filtret återtar
    // den inte. Att låta en synligt påslagen toggle tyst sluta gälla läser som
    // en bugg.
    if (this.labelFilter) {
      const wantUnlabelled = this.isFilteringUnlabelled();
      const matched: Category[] = [];
      for (const c of categories) {
        if (c.isSection) { matched.push(c); continue; }
        if (this.hideChecked && c.checked) continue;
        const key = c.label ? normalizeLabel(c.label) : null;
        if (wantUnlabelled ? !key : key === this.labelFilter) matched.push(c);
      }
      return matched.filter((c, i) => {
        if (!c.isSection) return true;
        const next = matched[i + 1];
        return !!next && !next.isSection;
      });
    }

    const shown: Category[] = [];
    let section: Category | null = null;
    for (const c of categories) {
      if (c.isSection) { section = c; shown.push(c); continue; }
      if (section && this.isCollapsed(section.id)) continue;
      if (this.hideChecked && c.checked) continue;
      shown.push(c);
    }
    if (!this.hideChecked) return shown;

    // Med "Dölj avklarade" på försvinner även rubriken när hela gruppen är klar.
    return shown.filter((c, i) => {
      if (!c.isSection || this.isCollapsed(c.id)) return true;
      const next = shown[i + 1];
      if (next && !next.isSection) return true;
      return this.sectionProgress(categories, c).total === 0;
    });
  }

  /** Raderna för checklistan, med rubrikernas delsummor och avdelare uträknade. */
  listRows(categories: Category[]): ListRow[] {
    const shown = this.visibleCategories(categories);
    return shown.map((category, i) => {
      const next = shown[i + 1];
      if (category.isSection) {
        const { checked, total } = this.sectionProgress(categories, category);
        return {
          category, isSection: true, checked, total,
          // Under ett filter visas gruppens punkter oavsett ihopfällning, så
          // pilen måste visa expanderat läge — annars pekar den åt fel håll
          // mot innehållet under sig. Det sparade läget rörs inte och kommer
          // tillbaka när filtret släpps.
          collapsed: this.labelFilter ? false : this.isCollapsed(category.id),
          showDivider: false,
        };
      }
      return {
        category, isSection: false, checked: 0, total: 0, collapsed: false,
        showDivider: !!next && !next.isSection,
      };
    });
  }

  // ─── Add categories panel ───────────────────────────────
  addPanelOpen = false;
  draftNames: string[] = ['', '', ''];

  openAddPanel(): void {
    this.addPanelOpen = true;
    this.draftNames = ['', '', ''];
  }

  closeAddPanel(): void {
    this.addPanelOpen = false;
  }

  onDraftChange(i: number): void {
    if (i === this.draftNames.length - 1 && this.draftNames[i].trim()) {
      this.draftNames.push('');
    }
  }

  onDraftEnter(i: number): void {
    if (i === this.draftNames.length - 1 && this.draftNames[i].trim()) {
      this.draftNames.push('');
    }
    setTimeout(() => {
      const inputs = document.querySelectorAll<HTMLInputElement>('.draft-input');
      inputs[i + 1]?.focus();
    });
  }

  removeDraft(i: number): void {
    if (this.draftNames.length === 1) {
      this.draftNames[0] = '';
    } else {
      this.draftNames.splice(i, 1);
    }
  }

  get hasAnyDraft(): boolean {
    return this.draftNames.some(n => n.trim().length > 0);
  }

  async saveDraftCategories(existingCategories: Category[], allowSections = false): Promise<void> {
    const names = this.draftNames.map(n => n.trim()).filter(n => n.length > 0);
    if (!names.length) return;
    // Kolon-genvägen gäller även här. Annars gör samma inskrivna text olika
    // saker beroende på vilken av de två inmatningarna man råkade använda.
    const newCategories: Category[] = names.flatMap(raw => {
      const asSection = allowSections && raw.endsWith(':');
      const name = asSection ? raw.slice(0, -1).trim() : raw;
      if (!name) return [];
      return [asSection
        ? { id: crypto.randomUUID(), name, count: 0, isSection: true }
        : { id: crypto.randomUUID(), name, count: 0 }];
    });
    if (!newCategories.length) return;
    await this.workspaceService.updateCategories(this.workspaceId, [...existingCategories, ...newCategories]);
    this.closeAddPanel();
  }

  // ─── Inline edit ────────────────────────────────────────
  editMode = false;
  editingCategoryId: string | null = null;
  editingCategoryName = '';
  newInlineCategoryName = '';

  readonly workspace$ = this.route.paramMap.pipe(
    switchMap(params => this.workspaceService.getWorkspace(params.get('id')!))
  );

  readonly isGuest$ = this.auth.user$.pipe(map(user => !!user?.isAnonymous));

  readonly isOwner$ = combineLatest([this.workspace$, this.auth.user$]).pipe(
    map(([workspace, user]) => !!user && workspace?.ownerId === user.uid)
  );

  readonly canAccessSettings$ = combineLatest([this.workspace$, this.auth.user$]).pipe(
    map(([workspace, user]) => !!user && (
      workspace?.ownerId === user.uid ||
      (workspace?.admins ?? []).includes(user.uid)
    ))
  );

  readonly changes$ = this.route.paramMap.pipe(
    switchMap(params =>
      this.workspaceService.getChanges(params.get('id')!).pipe(startWith([] as ChangeEvent[]))
    ),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  private get workspaceId(): string {
    return this.route.snapshot.paramMap.get('id')!;
  }

  // ─── Comment snackbar ───────────────────────────────────

  private showCommentSnackbar(message: string, openComment: () => void): void {
    this.snackBar.openFromComponent(CommentSnackbarComponent, {
      data: { message, onComment: openComment },
      duration: 6000,
    });
  }

  // ─── Counter / checkbox actions ─────────────────────────

  async increment(category: Category): Promise<void> {
    navigator.vibrate?.(10);
    const prev = category.count;
    const next = prev + 1;
    await this.workspaceService.increment(this.workspaceId, category.id);
    const { changeId, enableComments } = await this.promptAndLog(category, 'increment', prev, next);
    if (enableComments && changeId)
      this.showCommentSnackbar(category.name, () => this.openCommentDialog(category, changeId));
  }

  async decrement(category: Category): Promise<void> {
    if (category.count === 0) return;
    navigator.vibrate?.(10);
    const prev = category.count;
    const next = Math.max(0, prev - 1);
    await this.workspaceService.decrement(this.workspaceId, category.id);
    const { changeId, enableComments } = await this.promptAndLog(category, 'decrement', prev, next);
    if (enableComments && changeId)
      this.showCommentSnackbar(category.name, () => this.openCommentDialog(category, changeId));
  }

  resetCategory(category: Category): void {
    if (category.count === 0) return;
    this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Nollställ', message: `Nollställa "${category.name}" (${category.count})?` }
    }).afterClosed().subscribe(async confirmed => {
      if (!confirmed) return;
      const prev = category.count;
      await this.workspaceService.setCategoryCount(this.workspaceId, category.id, 0);
      const { changeId, enableComments } = await this.promptAndLog(category, 'decrement', prev, 0);
      if (enableComments && changeId)
        this.showCommentSnackbar(`${category.name} nollställd`, () => this.openCommentDialog(category, changeId));
    });
  }

  async toggleCheck(category: Category): Promise<void> {
    navigator.vibrate?.(10);
    const willBeChecked = !(category.checked ?? false);
    await this.workspaceService.toggleCheck(this.workspaceId, category.id);
    const { changeId, enableComments } = await this.promptAndLog(
      category,
      willBeChecked ? 'toggle_on' : 'toggle_off',
      category.checked ?? false,
      willBeChecked,
    );
    if (enableComments && changeId)
      this.showCommentSnackbar(category.name, () => this.openCommentDialog(category, changeId));
  }

  // ─── Inline category management ─────────────────────────

  startInlineEdit(category: Category): void {
    this.editingCategoryId = category.id;
    this.editingCategoryName = category.name;
  }

  cancelInlineEdit(): void {
    this.editingCategoryId = null;
    this.editingCategoryName = '';
  }

  saveInlineEdit(categories: Category[]): void {
    const name = this.editingCategoryName.trim();
    if (!name || !this.editingCategoryId) return;
    const updated = categories.map(c =>
      c.id === this.editingCategoryId ? { ...c, name } : c
    );
    this.workspaceService.updateCategories(this.workspaceId, updated);
    this.editingCategoryId = null;
    this.editingCategoryName = '';
  }

  addInlineCategory(categories: Category[], allowSections = false): void {
    let raw = this.newInlineCategoryName.trim();
    if (!raw) return;

    // "Tårta @Andreas" eller "Mjölk #ICA" sätter etiketten direkt — snabbvägen
    // när hela listan slås in i ett svep. Båda sigilerna gör samma sak: @ läses
    // rätt för personer, # för saker. Bara ett avslutande sigil-ord räknas, så
    // en punkt som heter "Maila @ supporten" påverkas inte.
    let label = '';
    if (allowSections) {
      const tagged = raw.match(/^(.*\S)\s+[@#](\S+)$/);
      if (tagged) { raw = tagged[1].trim(); label = tagged[2].trim(); }
    }

    // Avslutande kolon skapar en rubrik — samma sorts snabbväg.
    const asSection = allowSections && raw.endsWith(':');
    const name = asSection ? raw.slice(0, -1).trim() : raw;
    if (!name) return;
    const newCategory: Category = asSection
      ? { id: crypto.randomUUID(), name, count: 0, isSection: true }
      : { id: crypto.randomUUID(), name, count: 0 };
    if (label && !asSection) newCategory.label = label;
    const updated = [...categories, newCategory];
    this.workspaceService.updateCategories(this.workspaceId, updated);
    this.newInlineCategoryName = '';
  }

  /**
   * Gör om en befintlig punkt till rubrik eller tillbaka. Behövs för att
   * fältet inbjuder till att skriva punkter — den som inte förstod
   * rubrikknappen har redan hela listan inskriven som punkter.
   */
  convertRow(category: Category, categories: Category[]): void {
    const toSection = !category.isSection;

    const apply = () => {
      const updated = categories.map(c => {
        if (c.id !== category.id) return c;
        const next: Category = { ...c };
        if (toSection) {
          next.isSection = true;
          // En rubrik har inget eget tillstånd. Historiken ligger kvar i
          // Firestore och syns igen om raden görs till punkt på nytt.
          delete next.checked;
          delete next.label;
        } else {
          delete next.isSection;
        }
        return next;
      });
      this.workspaceService.updateCategories(this.workspaceId, updated);
      this.cancelInlineEdit();
    };

    // Bekräfta bara när något synligt faktiskt går förlorat.
    if (toSection && category.checked) {
      this.dialog.open(ConfirmDialogComponent, {
        data: {
          title: 'Gör till rubrik',
          message: `"${category.name}" är avbockad. En rubrik kan inte bockas av, så markeringen försvinner. Historiken finns kvar.`,
          confirmText: 'Gör till rubrik',
        }
      }).afterClosed().subscribe(confirmed => { if (confirmed) apply(); });
      return;
    }
    apply();
  }

  // ─── Textvy (snabbredigering) ───────────────────────────

  /** Signatur över det som textvyn kan skriva över — för att upptäcka krockar. */
  private categoriesSignature(categories: Category[]): string {
    return categories
      .map(c => [c.id, c.name, c.checked ? 1 : 0, c.isSection ? 1 : 0, c.label ?? ''].join(''))
      .join('');
  }

  async openTextEditor(workspace: Workspace): Promise<void> {
    const openedWith = this.categoriesSignature(workspace.categories);

    const text = await firstValueFrom(
      this.dialog.open(TextEditDialogComponent, {
        data: {
          text: categoriesToText(workspace.categories),
          labelName: labelNameOf(workspace),
        },
        width: '100vw',
        maxWidth: '100vw',
        height: '100dvh',
        maxHeight: '100dvh',
        panelClass: 'text-edit-panel',
      }).afterClosed()
    );
    if (text === null || text === undefined) return;

    // Listan är delad och i realtid. Sitter man en stund i editorn kan någon
    // annan ha hunnit ändra — hela arrayen ersätts vid sparning, så utan den
    // här kontrollen försvinner deras ändringar tyst.
    const current = await firstValueFrom(this.workspace$);
    if (this.categoriesSignature(current.categories) !== openedWith) {
      const proceed = await firstValueFrom(
        this.dialog.open(ConfirmDialogComponent, {
          data: {
            title: 'Listan har ändrats',
            message: 'Någon annan har ändrat listan medan du redigerade. Sparar du nu ersätts deras ändringar med din text.',
            confirmText: 'Spara ändå',
          }
        }).afterClosed()
      );
      if (!proceed) return;
    }

    await this.workspaceService.updateCategories(
      this.workspaceId,
      textToCategories(text, current.categories),
    );
    this.exitEditMode();
  }

  /** "Rubrik"-knappen — samma resultat som att avsluta med kolon. */
  addInlineSection(categories: Category[]): void {
    // Rubriker har ingen etikett, så en avslutande sigil måste bort. Annars
    // blir "Mat @Andreas" en rubrik som heter just det.
    const name = this.newInlineCategoryName
      .trim()
      .replace(/\s+[@#]\S+$/, '')
      .replace(/:$/, '')
      .trim();
    if (!name) return;
    const section: Category = { id: crypto.randomUUID(), name, count: 0, isSection: true };
    this.workspaceService.updateCategories(this.workspaceId, [...categories, section]);
    this.newInlineCategoryName = '';
  }

  dropCategory(event: CdkDragDrop<Category[]>, categories: Category[]): void {
    if (event.previousIndex === event.currentIndex) return;
    const reordered = [...categories];
    moveItemInArray(reordered, event.previousIndex, event.currentIndex);
    this.workspaceService.updateCategories(this.workspaceId, reordered);
  }

  confirmDeleteInline(category: Category, categories: Category[]): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: category.isSection
        ? { title: 'Ta bort rubrik', message: `Ta bort "${category.name}"? Punkterna under den ligger kvar.` }
        : { title: 'Ta bort punkt', message: `Ta bort "${category.name}"?` }
    }).afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      const updated = categories.filter(c => c.id !== category.id);
      this.workspaceService.updateCategories(this.workspaceId, updated);
      if (category.isSection && this.collapsed.delete(category.id)) this.writeCollapsed();
    });
  }

  exitEditMode(): void {
    this.editMode = false;
    this.editingCategoryId = null;
    this.editingCategoryName = '';
    this.newInlineCategoryName = '';
  }

  // ─── Share link ─────────────────────────────────────────

  async openShareDialog(workspace: Workspace): Promise<void> {
    const user = await firstValueFrom(this.auth.user$);
    this.dialog.open(ShareDialogComponent, {
      data: {
        workspace,
        workspaceId: this.workspaceId,
        currentUserEmail: user?.email ?? '',
        canManage: workspace.ownerId === user?.uid ||
                   (workspace.admins ?? []).includes(user?.uid ?? ''),
      },
      width: '380px',
      maxWidth: '95vw',
    });
  }

  // ─── Existing methods ────────────────────────────────────

  private async promptAndLog(
    category: Category,
    changeType: ChangeType,
    previousValue: number | boolean,
    newValue: number | boolean,
  ): Promise<{ changeId: string | null; enableComments: boolean }> {
    const [user, workspace] = await Promise.all([
      firstValueFrom(this.auth.user$),
      firstValueFrom(this.workspace$),
    ]);
    if (!user) return { changeId: null, enableComments: false };
    try {
      const changeId = await this.workspaceService.logChange(this.workspaceId, {
        workspaceId: this.workspaceId,
        categoryId: category.id,
        categoryName: category.name,
        changeType,
        previousValue,
        newValue,
        userId: user.uid,
        userEmail: user.email ?? (user.isAnonymous ? 'Gäst' : ''),
      });
      return { changeId, enableComments: workspace.enableComments ?? false };
    } catch (e) {
      console.error('logChange failed:', e);
      return { changeId: null, enableComments: false };
    }
  }

  private async openCommentDialog(category: Category, changeId: string): Promise<void> {
    const changes = await firstValueFrom(this.changes$);
    const previousComments = [...new Set(
      changes.filter(c => c.categoryId === category.id && c.comment).map(c => c.comment!)
    )];
    const comment = await firstValueFrom(
      this.dialog.open(CommentDialogComponent, {
        data: { categoryName: category.name, changeDescription: '', previousComments },
        width: '360px',
      }).afterClosed()
    ) ?? null;
    if (comment) {
      await this.workspaceService.addComment(this.workspaceId, changeId, comment);
    }
  }

  wsColor(id: string): string {
    return paletteColor(id);
  }

  lastChangeFor(categoryId: string, changes: ChangeEvent[]): ChangeEvent | null {
    return changes.find(c => c.categoryId === categoryId) ?? null;
  }

  timeAgo(timestamp: any): string {
    if (!timestamp) return '';
    const date: Date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'just nu';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min sedan`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h sedan`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'igår';
    return `${days} dagar sedan`;
  }

  shortEmail(email: string): string {
    return email.split('@')[0];
  }

  async loadExample(workspace: Workspace): Promise<void> {
    const mode = workspace.mode ?? 'counter';
    const names = mode === 'counter'
      ? ['Kaffe', 'Möten', 'Pauser', 'Samtal']
      : ['Handla mat', 'Betala räkningar', 'Städa', 'Ring läkaren'];
    const categories: Category[] = names.map(name => ({ id: crypto.randomUUID(), name, count: 0 }));
    await this.workspaceService.updateCategories(this.workspaceId, categories);
    this.showExampleHint = false;
  }

  hasValues(workspace: Workspace): boolean {
    const items = listItems(workspace.categories);
    if ((workspace.mode ?? 'counter') === 'checkbox') {
      return items.some(c => c.checked);
    }
    return items.some(c => c.count > 0);
  }

  checkedCount(categories: Category[]): number {
    return listItems(categories).filter(c => c.checked).length;
  }

  progressPct(categories: Category[]): number {
    const total = listItems(categories).length;
    if (!total) return 0;
    return Math.round(this.checkedCount(categories) / total * 100);
  }

  progressMessage(categories: Category[]): string {
    const pct = this.progressPct(categories);
    if (pct === 0)  return 'Sätt igång! 🚀';
    if (pct < 25)   return 'Bra start! 👏';
    if (pct < 50)   return 'På god väg! 💪';
    if (pct === 50) return 'Halvvägs! 🌟';
    if (pct < 75)   return 'Mer än hälften klar! 💪';
    if (pct < 100)  return 'Nästan klar! 🔥';
    return 'Klart! Bra jobbat! 🎉';
  }

  goBack(): void {
    this.router.navigate(['/']);
  }

  goToAdmin(): void {
    this.router.navigate(['/workspace', this.workspaceId, 'admin']);
  }

  confirmReset(): void {
    this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Nollställ', message: 'Vill du nollställa allt?' }
    }).afterClosed().subscribe(async confirmed => {
      if (!confirmed) return;
      const [workspace, user] = await Promise.all([
        firstValueFrom(this.workspace$),
        firstValueFrom(this.auth.user$),
      ]);
      if (!user) return;
      await this.workspaceService.reset(this.workspaceId, workspace.categories);
      const isCheckbox = (workspace.mode ?? 'counter') === 'checkbox';
      const affected = listItems(workspace.categories).filter(c =>
        isCheckbox ? (c.checked ?? false) : (c.count ?? 0) > 0
      );
      await Promise.all(affected.map(c =>
        this.workspaceService.logChange(this.workspaceId, {
          workspaceId: this.workspaceId,
          categoryId: c.id,
          categoryName: c.name,
          changeType: isCheckbox ? 'toggle_off' : 'decrement',
          previousValue: isCheckbox ? true : c.count,
          newValue: isCheckbox ? false : 0,
          userId: user.uid,
          userEmail: user.email ?? '',
          comment: 'Nollställd',
        })
      ));
    });
  }

  async exportPng(): Promise<void> {
    const workspace = await firstValueFrom(this.workspace$);
    const logo = await this.loadLogoImage();

    let sourceCanvas: HTMLCanvasElement;
    if ((workspace.mode ?? 'counter') === 'checkbox') {
      sourceCanvas = this.buildCheckboxCanvas(workspace, logo);
    } else {
      if (!this.chartComponent) return;
      const chartCanvas = this.chartComponent.getCanvas();
      const padding = 20;
      const footerH = 28;
      const tempCtx = document.createElement('canvas').getContext('2d')!;
      const notesH = workspace.notes
        ? this.drawNotesText(tempCtx, workspace.notes, 0, 0, chartCanvas.width, false) + 16
        : 0;
      sourceCanvas = document.createElement('canvas');
      sourceCanvas.width = chartCanvas.width + padding * 2;
      sourceCanvas.height = chartCanvas.height + padding * 2 + notesH + footerH;
      const ctx = sourceCanvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sourceCanvas.width, sourceCanvas.height);
      ctx.drawImage(chartCanvas, padding, padding);
      if (workspace.notes) {
        ctx.fillStyle = '#757575';
        this.drawNotesText(ctx, workspace.notes, padding, chartCanvas.height + padding + 4, chartCanvas.width);
      }
      this.drawExportFooter(ctx, sourceCanvas.width, sourceCanvas.height - 8, logo);
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      sourceCanvas.toBlob(b => b ? resolve(b) : reject(new Error('Export misslyckades')), 'image/png')
    );

    const filename = `${workspace.title}.png`;
    const file = new File([blob], filename, { type: 'image/png' });

    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: workspace.title }); return; } catch { }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  private buildCheckboxCanvas(workspace: Workspace, logo: HTMLImageElement): HTMLCanvasElement {
    const W = 400;
    const PAD = 24;
    const ROW = 44;
    const SECTION_ROW = 40;
    const BOX = 20;
    const TITLE_H = 76;
    const FOOTER_H = 40;
    const maxTextW = W - PAD * 2;

    const tempCtx = document.createElement('canvas').getContext('2d')!;
    const notesH = workspace.notes
      ? this.drawNotesText(tempCtx, workspace.notes, 0, 0, maxTextW, false) + 12
      : 0;

    const items = listItems(workspace.categories);
    const sectionCount = workspace.categories.length - items.length;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = PAD + TITLE_H + notesH
      + items.length * ROW + sectionCount * SECTION_ROW
      + FOOTER_H + PAD;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let y = PAD;

    // Title
    ctx.fillStyle = '#212121';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(workspace.title, PAD, y + 20);

    // Progress line
    const checked = items.filter(c => c.checked).length;
    const total = items.length;
    const pct = total > 0 ? Math.round(checked / total * 100) : 0;
    ctx.fillStyle = '#757575';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`${checked} av ${total} klara · ${pct}%`, PAD, y + 44);

    // Progress bar
    const barY = y + 56;
    const barW = W - PAD * 2;
    ctx.fillStyle = '#e0e0e0';
    this.roundRect(ctx, PAD, barY, barW, 6, 3);
    ctx.fill();
    if (pct > 0) {
      ctx.fillStyle = '#4caf50';
      this.roundRect(ctx, PAD, barY, barW * pct / 100, 6, 3);
      ctx.fill();
    }

    y += TITLE_H;

    // Notes
    if (workspace.notes) {
      ctx.fillStyle = '#757575';
      const drawnH = this.drawNotesText(ctx, workspace.notes, PAD, y, maxTextW);
      y += drawnH + 12;
    }

    // Category rows
    for (const cat of workspace.categories) {
      if (cat.isSection) {
        const { checked: sChecked, total: sTotal } = this.sectionProgress(workspace.categories, cat);
        const baseline = y + SECTION_ROW - 14;
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillStyle = '#616161';
        ctx.fillText(cat.name.toUpperCase(), PAD, baseline);
        if (sTotal > 0) {
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillStyle = '#9e9e9e';
          const meta = `${sChecked}/${sTotal}`;
          ctx.fillText(meta, W - PAD - ctx.measureText(meta).width, baseline);
        }
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD, y + SECTION_ROW - 5);
        ctx.lineTo(W - PAD, y + SECTION_ROW - 5);
        ctx.stroke();
        y += SECTION_ROW;
        continue;
      }

      const boxY = y + (ROW - BOX) / 2;

      if (cat.checked) {
        ctx.fillStyle = '#4caf50';
        this.roundRect(ctx, PAD, boxY, BOX, BOX, 4);
        ctx.fill();
        // Checkmark
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(PAD + 4,      boxY + BOX / 2);
        ctx.lineTo(PAD + BOX / 2 - 1, boxY + BOX - 5);
        ctx.lineTo(PAD + BOX - 4, boxY + 5);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#bdbdbd';
        ctx.lineWidth = 1.5;
        this.roundRect(ctx, PAD, boxY, BOX, BOX, 4);
        ctx.stroke();
      }

      // Label chip, right-aligned — measured first so the name truncates
      // around it instead of running underneath.
      const label = cat.label?.trim();
      let reserved = 0;
      if (label) {
        // Pricken sist, i linje med appen: högerställt innehåll radar bara upp
        // sig om det som ligger längst till höger är det som har fast bredd.
        ctx.font = '12px system-ui, sans-serif';
        const dot = 8;
        const textW = ctx.measureText(label).width;
        const chipW = textW + 6 + dot;
        reserved = chipW + 12;
        const chipY = y + ROW / 2;
        ctx.fillStyle = '#757575';
        ctx.fillText(label, W - PAD - chipW, chipY + 4);
        ctx.fillStyle = labelColorIn(workspace.categories, label);
        ctx.beginPath();
        ctx.arc(W - PAD - dot / 2, chipY, dot / 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Category name (truncate if needed)
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillStyle = cat.checked ? '#212121' : '#757575';
      const textX = PAD + BOX + 12;
      const maxW = W - textX - PAD - reserved;
      let name = cat.name;
      while (ctx.measureText(name).width > maxW && name.length > 1) {
        name = name.slice(0, -1);
      }
      if (name !== cat.name) name = name.slice(0, -1) + '…';
      ctx.fillText(name, textX, y + ROW / 2 + 5);

      // Row divider
      ctx.strokeStyle = '#f5f5f5';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD, y + ROW);
      ctx.lineTo(W - PAD, y + ROW);
      ctx.stroke();

      y += ROW;
    }

    // Footer
    this.drawExportFooter(ctx, W, y + PAD + 12, logo);

    return canvas;
  }

  /**
   * Draws (or measures when draw=false) wrapped + newline-respecting notes text.
   * Returns total pixel height used.
   */
  private drawNotesText(
    ctx: CanvasRenderingContext2D,
    notes: string,
    x: number, y: number,
    maxWidth: number,
    draw = true
  ): number {
    const LINE_H = 17;
    ctx.font = '13px system-ui, sans-serif';
    let totalH = 0;
    for (const para of notes.split('\n')) {
      if (!para.trim()) { totalH += Math.round(LINE_H * 0.6); continue; }
      let line = '';
      for (const word of para.split(' ')) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) {
          if (draw) ctx.fillText(line, x, y + totalH + 13);
          totalH += LINE_H;
          line = word;
        } else {
          line = test;
        }
      }
      if (line) {
        if (draw) ctx.fillText(line, x, y + totalH + 13);
        totalH += LINE_H;
      }
    }
    return totalH;
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y,     x + w, y + r,     r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x,     y + h, x,     y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x,     y,     x + r, y,         r);
    ctx.closePath();
  }

  private loadLogoImage(): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = 'icons/icon-192x192.png';
    });
  }

  private drawExportFooter(ctx: CanvasRenderingContext2D, canvasWidth: number, y: number, logo: HTMLImageElement): void {
    const logoSize = 14;
    const gap = 5;
    const text = '© Koll på läget? · Durbacken Design';
    ctx.font = '11px system-ui, sans-serif';
    const textWidth = ctx.measureText(text).width;
    const totalWidth = logoSize + gap + textWidth;
    const startX = (canvasWidth - totalWidth) / 2;

    // Logo with rounded corners via clip
    ctx.save();
    const r = 3;
    ctx.beginPath();
    ctx.moveTo(startX + r, y - logoSize);
    ctx.lineTo(startX + logoSize - r, y - logoSize);
    ctx.arcTo(startX + logoSize, y - logoSize, startX + logoSize, y - logoSize + r, r);
    ctx.lineTo(startX + logoSize, y - r);
    ctx.arcTo(startX + logoSize, y, startX + logoSize - r, y, r);
    ctx.lineTo(startX + r, y);
    ctx.arcTo(startX, y, startX, y - r, r);
    ctx.lineTo(startX, y - logoSize + r);
    ctx.arcTo(startX, y - logoSize, startX + r, y - logoSize, r);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(logo, startX, y - logoSize, logoSize, logoSize);
    ctx.restore();

    ctx.fillStyle = '#bdbdbd';
    ctx.textAlign = 'left';
    ctx.fillText(text, startX + logoSize + gap, y - 1);
  }

  async exportXls(): Promise<void> {
    const [workspace, changes] = await Promise.all([
      firstValueFrom(this.workspace$),
      firstValueFrom(this.changes$),
    ]);

    const rows = [...changes].reverse().map(c => {
      const date = c.timestamp?.toDate?.() ?? new Date();
      return {
        'Datum':      date.toLocaleDateString('sv-SE'),
        'Tid':        date.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }),
        'Användare':  c.userEmail,
        'Punkt':      c.categoryName,
        'Ändring':    this.describeChange(c),
        'Kommentar':  c.comment ?? '',
      };
    });

    const { utils, writeFile } = await import('xlsx');

    // Build header rows: title + optional notes lines + blank separator
    const headerAoa: string[][] = [[workspace.title]];
    if (workspace.notes) {
      workspace.notes.split('\n').forEach(line => headerAoa.push([line]));
    }
    headerAoa.push([]); // blank row before data

    const sheet = utils.aoa_to_sheet(headerAoa);
    utils.sheet_add_json(sheet, rows, { origin: { r: headerAoa.length, c: 0 } });

    const wb = utils.book_new();
    utils.book_append_sheet(wb, sheet, 'Historik');
    writeFile(wb, `${workspace.title}-historik.xlsx`);
  }

  private describeChange(change: ChangeEvent): string {
    switch (change.changeType as ChangeType) {
      case 'increment': return `${change.previousValue} → ${change.newValue}`;
      case 'decrement': return `${change.previousValue} → ${change.newValue}`;
      case 'toggle_on':  return 'Avbockad → Ikryssad';
      case 'toggle_off': return 'Ikryssad → Avbockad';
    }
  }
}
