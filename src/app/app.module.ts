import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { LoginComponent } from './components/login/login.component';
import { LockComponent } from './components/lock/lock.component';
import { PortariaComponent } from './components/portaria/portaria.component';
import { ModalRetiradaComponent } from './components/modal-retirada/modal-retirada.component';
import { PainelSindicoComponent } from './components/painel-sindico/painel-sindico.component';

@NgModule({
  declarations: [],
  imports: [
    BrowserModule,
    CommonModule,
    FormsModule,
    AppRoutingModule,
    // bootstrap standalone AppComponent
    AppComponent,
  ],
  providers: [],
  bootstrap: [AppComponent],
})
export class AppModule {}
