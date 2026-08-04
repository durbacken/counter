import { Component, OnInit, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { AsyncPipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface LabelDialogData {
  categoryName: string;
  current: string | null;
  /**
   * Etiketter som redan används i listan, med färg. Färgen räknas ut av
   * anroparen eftersom den beror på etikettens plats i listan, inte på namnet.
   */
  existing: { name: string; color: string }[];
  /** Vad etiketten kallas i den här listan — "Etikett", "Ansvarig", "Butik". */
  labelName: string;
}

/** Stängs med etiketten, `''` för att rensa den, eller `null` för avbryt. */
@Component({
  selector: 'app-label-dialog',
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatAutocompleteModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.labelName }}</h2>
    <mat-dialog-content>
      <p class="cat-name">{{ data.categoryName }}</p>

      <!-- Att trycka på en befintlig etikett är det snabbaste sättet att
           undvika en felstavning som skulle dela upp sammanställningen. -->
      @if (data.existing.length) {
        <div class="name-chips">
          @for (e of data.existing; track e.name) {
            <button class="name-chip"
                    [class.selected]="isCurrent(e.name)"
                    [style.border-color]="e.color"
                    (click)="pick(e.name)">
              <span class="dot" [style.background]="e.color"></span>
              {{ e.name }}
            </button>
          }
        </div>
      }

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>{{ data.existing.length ? 'Eller skriv en ny' : data.labelName }}</mat-label>
        <input matInput
               [formControl]="nameControl"
               [matAutocomplete]="auto"
               (keydown.enter)="save()"
               placeholder="T.ex. Andreas"
               autocomplete="off" />
        <mat-autocomplete #auto="matAutocomplete">
          @for (option of filtered$ | async; track option) {
            <mat-option [value]="option">{{ option }}</mat-option>
          }
        </mat-autocomplete>
      </mat-form-field>

      <!-- Genvägen bodde tidigare under tilläggsfältet, men blev missvisande
           intill Rubrik-knappen: rubriker kan inte ha etikett. Här är den
           däremot i sitt sammanhang. -->
      <p class="shortcut-tip">
        Tips: du kan skriva <code>&#64;Namn</code> eller <code>#Namn</code> sist när du
        lägger till en punkt, så sätts {{ data.labelName.toLowerCase() }} direkt.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (data.current) {
        <button mat-button class="clear-btn" (click)="clear()">
          <mat-icon>label_off</mat-icon>
          Ta bort
        </button>
      }
      <button mat-button (click)="ref.close(null)">Avbryt</button>
      <button mat-flat-button color="primary" (click)="save()">Spara</button>
    </mat-dialog-actions>
  `,
  styles: [`
    mat-dialog-content { min-width: 280px; }
    .cat-name { color: var(--text-secondary); font-size: 14px; margin: 0 0 16px; }
    .full-width { width: 100%; }

    .name-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 16px;
    }

    .name-chip {
      display: flex;
      align-items: center;
      gap: 6px;
      background: none;
      border: 1px solid var(--divider);
      border-radius: 16px;
      padding: 5px 12px;
      font-size: 13px;
      font-family: inherit;
      color: var(--text-primary);
      cursor: pointer;

      .dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }

      &.selected { font-weight: 600; border-width: 2px; }
    }

    .clear-btn {
      margin-right: auto;
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
    }

    .shortcut-tip {
      font-size: 11px;
      color: var(--text-secondary);
      line-height: 1.5;
      margin: 4px 0 0;

      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        color: var(--text-primary);
      }
    }
  `]
})
export class LabelDialogComponent implements OnInit {
  readonly data = inject<LabelDialogData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<LabelDialogComponent>);

  readonly nameControl = new FormControl(this.data.current ?? '');
  filtered$!: Observable<string[]>;

  ngOnInit(): void {
    this.filtered$ = this.nameControl.valueChanges.pipe(
      map(value => {
        const lower = (value ?? '').toLowerCase().trim();
        if (!lower) return [];
        return this.data.existing
          .map(e => e.name)
          .filter(n => n.toLowerCase().includes(lower));
      })
    );
  }

  isCurrent(name: string): boolean {
    return (this.nameControl.value ?? '').trim().toLowerCase() === name.toLowerCase();
  }

  /** Ett tryck på ett befintligt namn sparar direkt — inget extra steg. */
  pick(name: string): void {
    this.ref.close(name);
  }

  clear(): void {
    this.ref.close('');
  }

  save(): void {
    this.ref.close((this.nameControl.value ?? '').trim());
  }
}
