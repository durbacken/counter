import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Clipboard } from '@angular/cdk/clipboard';
import { listItems, textToCategories } from '../../models/counter.model';

export interface TextEditDialogData {
  text: string;
  /** Vad etiketterna kallas i den här listan — "Etikett", "Ansvarig", "Butik". */
  labelName: string;
}

/** Stängs med den nya texten, eller `null` för avbryt. */
@Component({
  selector: 'app-text-edit-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="wrap">
      <div class="head">
        <h2>Snabbredigera</h2>
        <button mat-icon-button (click)="ref.close(null)" aria-label="Stäng">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <!-- Permanent synlig, för att formatet är hela poängen med vyn.
           Ett exempel gör mer än en beskrivning, så det finns båda. -->
      <div class="legend">
        <p class="legend-title">Hela listan som text — en rad per punkt</p>
        <table>
          <tr>
            <td><code>Mat &amp; dryck:</code></td>
            <td>rad som slutar med <strong>:</strong> blir en rubrik</td>
          </tr>
          <tr>
            <td><code>- [ ] Tårta</code></td>
            <td>en punkt</td>
          </tr>
          <tr>
            <td><code>- [x] Snacks</code></td>
            <td>avbockad punkt</td>
          </tr>
          <tr>
            <td><code>&#64;Andreas</code></td>
            <td>sist på raden — sätter {{ data.labelName.toLowerCase() }}</td>
          </tr>
        </table>
        <p class="legend-foot">
          Bindestreck och kryssruta är valfria — en rad med bara text blir också en punkt.
        </p>
      </div>

      <textarea class="editor"
                [(ngModel)]="text"
                spellcheck="false"
                autocapitalize="sentences"
                autocorrect="off"
                placeholder="Mat &amp; dryck:&#10;- [ ] Beställa tårta &#64;Andreas&#10;- [ ] Alkoholfritt"></textarea>

      <!-- Direkt återkoppling på hur texten tolkas, så syntaxen går att lära
           sig utan att spara och se efteråt. -->
      <p class="parsed">{{ summary }}</p>

      <div class="actions">
        <button mat-button (click)="copy()">
          <mat-icon>content_copy</mat-icon>
          Kopiera
        </button>
        <span class="spacer"></span>
        <button mat-button (click)="ref.close(null)">Avbryt</button>
        <button mat-flat-button color="primary" (click)="ref.close(text)">Spara</button>
      </div>
    </div>
  `,
  styles: [`
    .wrap {
      display: flex;
      flex-direction: column;
      height: 100%;
      box-sizing: border-box;
      padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    }

    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
      h2 { font-size: 18px; font-weight: 500; margin: 0; color: var(--text-primary); }
    }

    .legend {
      flex-shrink: 0;
      background: var(--surface-variant);
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;

      .legend-title {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-primary);
        margin: 0 0 6px;
      }

      table { border-collapse: collapse; }
      td {
        font-size: 11px;
        color: var(--text-secondary);
        padding: 2px 0;
        vertical-align: top;
        &:first-child { padding-right: 10px; white-space: nowrap; }
      }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        color: var(--text-primary);
      }
      strong { color: var(--text-primary); }

      .legend-foot {
        font-size: 11px;
        color: var(--text-secondary);
        margin: 6px 0 0;
        line-height: 1.4;
      }
    }

    .editor {
      flex: 1;
      min-height: 180px;
      width: 100%;
      box-sizing: border-box;
      resize: none;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
      line-height: 1.6;
      padding: 10px;
      border: 1px solid var(--divider);
      border-radius: 8px;
      background: var(--surface);
      color: var(--text-primary);

      &:focus { outline: none; border-color: #1976d2; }
    }

    .parsed {
      flex-shrink: 0;
      font-size: 11px;
      color: var(--text-secondary);
      margin: 6px 0 0;
      font-variant-numeric: tabular-nums;
    }

    .actions {
      display: flex;
      align-items: center;
      flex-shrink: 0;
      padding-top: 8px;
      gap: 4px;
      .spacer { flex: 1; }
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
    }
  `]
})
export class TextEditDialogComponent {
  readonly data = inject<TextEditDialogData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<TextEditDialogComponent>);
  private readonly clipboard = inject(Clipboard);
  private readonly snackbar = inject(MatSnackBar);

  text = this.data.text;

  get summary(): string {
    const parsed = textToCategories(this.text);
    const items = listItems(parsed).length;
    const sections = parsed.length - items;
    const checked = listItems(parsed).filter(c => c.checked).length;
    if (!parsed.length) {
      // Varningen gäller bara om det fanns något att förlora. Öppnas vyn på en
      // tom lista är tomhet utgångsläget, inte en radering.
      return this.data.text
        ? 'Tom lista — sparar du nu tas alla punkter bort.'
        : 'Skriv eller klistra in listan ovan.';
    }
    const parts = [`${items} ${items === 1 ? 'punkt' : 'punkter'}`];
    if (sections) parts.push(`${sections} ${sections === 1 ? 'rubrik' : 'rubriker'}`);
    if (checked) parts.push(`${checked} avbockade`);
    return `Tolkas som ${parts.join(', ')}.`;
  }

  copy(): void {
    this.clipboard.copy(this.text);
    this.snackbar.open('Texten kopierad!', 'Stäng', { duration: 2500 });
  }
}
