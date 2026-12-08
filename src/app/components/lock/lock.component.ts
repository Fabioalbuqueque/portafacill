import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';

@Component({
  selector: 'app-lock',
  templateUrl: './lock.component.html',
  styleUrls: ['./lock.component.css'],
  standalone: true,
  imports: [CommonModule, FormsModule],
})
export class LockComponent implements OnInit, OnDestroy {
  substituto = '';
  timer = signal('00:00');
  private interval: ReturnType<typeof setInterval> | null = null;

  constructor(public pf: PortafacilService) {}

  ngOnInit(): void {
    this.interval = setInterval(() => {
      const alm = this.pf.almoco();
      if (!alm) return;
      const diff = Math.floor((Date.now() - alm.tsSaida.getTime()) / 1000);
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      this.timer.set(`${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`);
    }, 1000);
  }

  ngOnDestroy(): void {
    if (this.interval) clearInterval(this.interval);
  }

  async assumir(): Promise<void> {
    if (!this.substituto.trim()) {
      this.pf.toast('Informe o nome de quem vai assumir.');
      return;
    }
    await this.pf.assumirPortaria(this.substituto.trim());
  }

  cancelarAlmoco(): void {
    this.pf.cancelarAlmoco();
  }
}
