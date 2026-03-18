import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoginComponent } from './components/login/login.component';
import { LockComponent } from './components/lock/lock.component';
import { PortariaComponent } from './components/portaria/portaria.component';
import { PortafacilService } from './services/portafacil.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
  standalone: true,
  imports: [CommonModule, LoginComponent, LockComponent, PortariaComponent],
})
export class AppComponent {
  constructor(public pf: PortafacilService) {}
}
