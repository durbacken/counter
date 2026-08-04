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
import { assigneeColor } from '../../models/counter.model';

export interface AssigneeDialogData {
  categoryName: string;
  current: string | null;
  /** Namn som redan används i listan. */
  existing: string[];
}

/** Stängs med namnet, `''` för att rensa ansvarig, eller `null` för avbryt. */
@Component({
  selector: 'app-assignee-dialog',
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
    <h2 mat-dialog-title>Ansvarig</h2>
    <mat-dialog-content>
      <p class="cat-name">{{ data.categoryName }}</p>

      <!-- Att trycka på ett befintligt namn är det snabbaste sättet att
           undvika en felstavning som skulle dela upp sammanställningen. -->
      @if (data.existing.length) {
        <div class="name-chips">
          @for (name of data.existing; track name) {
            <button class="name-chip"
                    [class.selected]="isCurrent(name)"
                    [style.border-color]="color(name)"
                    (click)="pick(name)">
              <span class="dot" [style.background]="color(name)"></span>
              {{ name }}
            </button>
          }
        </div>
      }

      <mat-form-field appearance="outline" class="full-width">
        <mat-label>{{ data.existing.length ? 'Eller skriv ett nytt namn' : 'Namn' }}</mat-label>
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
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (data.current) {
        <button mat-button class="clear-btn" (click)="clear()">
          <mat-icon>person_remove</mat-icon>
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
  `]
})
export class AssigneeDialogComponent implements OnInit {
  readonly data = inject<AssigneeDialogData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<AssigneeDialogComponent>);

  readonly nameControl = new FormControl(this.data.current ?? '');
  filtered$!: Observable<string[]>;

  ngOnInit(): void {
    this.filtered$ = this.nameControl.valueChanges.pipe(
      map(value => {
        const lower = (value ?? '').toLowerCase().trim();
        if (!lower) return [];
        return this.data.existing.filter(n => n.toLowerCase().includes(lower));
      })
    );
  }

  color(name: string): string {
    return assigneeColor(name);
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
