import { Component, Input, Output, EventEmitter, signal, computed, ViewChild, ElementRef, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';

@Component({
  selector: 'app-modal-retirada',
  templateUrl: './modal-retirada.component.html',
  styleUrls: ['./modal-retirada.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule],
})
export class ModalRetiradaComponent implements AfterViewInit {
  // Tornamos a chave reativa para que os `computed` reajam quando o modal for aberto
  private _chave = signal('');
  @Input()
  set chave(v: string) { this._chave.set(v || ''); }
  get chave(): string { return this._chave(); }
  @Output() fechar    = new EventEmitter<void>();
  @Output() confirmar = new EventEmitter<{ chave: string; quemRetrou: string }>();

  @ViewChild('inputNome') inputNome!: ElementRef;

  quemRetrou = '';
  private _quem = signal('');

  constructor(public pf: PortafacilService) {}

  ngAfterViewInit(): void {
    // Auto-focus no input em dispositivos mobile para melhor UX
    setTimeout(() => {
      if (this.inputNome) {
        this.inputNome.nativeElement.focus();
      }
    }, 300);
  }

  onQuemChange(v: string): void {
    this._quem.set(v);
  }

  descricao = computed(() => {
    const enc = this.pf.encomendas().get(this.chave);
    if (!enc) return '';
    return `Bloco ${enc.bloco} · Apto ${enc.apto} — ${enc.quantidade} item(ns). Quem está retirando?`;
  });

  msgPreview = computed(() => {
    const enc  = this.pf.encomendas().get(this.chave);
    const quem = this._quem();
    if (!enc || !quem.trim()) return '';
    return this.pf.buildMsgRetirada(enc, quem.trim());
  });

  confirmar_(): void {
    if (!this.quemRetrou.trim()) { this.pf.toast('Informe o nome de quem retirou.'); return; }
    this.confirmar.emit({ chave: this.chave, quemRetrou: this.quemRetrou.trim() });
  }
}
