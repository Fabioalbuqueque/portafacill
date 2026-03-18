import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';

@Component({
  selector: 'app-painel-sindico',
  templateUrl: './painel-sindico.component.html',
  styleUrls: ['./painel-sindico.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule],
})
export class PainelSindicoComponent {
  editando = signal(false);
  novoNome = '';

  constructor(public pf: PortafacilService) {}

  salvar(): void {
    if (this.novoNome.trim().length < 3) { this.pf.toast('Nome muito curto.'); return; }
    this.pf.atualizarNomeCondominio(this.novoNome.trim());
    this.editando.set(false);
  }
}
