import {Modal} from '../../../components/modal/modal.js';
import {DateInput} from '../../../components/date-input/date-input.js';
import {MEASUREMENTS} from '../../../../shared/measurements.js';
import type {BiometricMeasurement, MeasurementKey} from '../../../../shared/types/index.js';

export class MeasurementInput {
    private readonly modal: Modal;
    private readonly button = document.createElement('button');
    private readonly form = document.createElement('form');
    private readonly status = document.createElement('p');
    private readonly fields = new Map<MeasurementKey, HTMLInputElement>();
    private readonly date: DateInput;
    private readonly save = document.createElement('button');
    private readonly cancel = document.createElement('button');
    private selectedDate: number | null = null;
    private dirty = false;
    private saving = false;

    constructor(dashboard: HTMLElement, private readonly rows: () => BiometricMeasurement[], private readonly refresh: (row: BiometricMeasurement) => void) {
        this.button.type = 'button';
        this.button.disabled = true;
        this.button.className = 'interactable-button measurements-input-button';
        this.button.textContent = 'Input';
        dashboard.querySelector('.biometrics-new-effort-btn')!.after(this.button);
        this.modal = new Modal(dashboard, 'Input Measurements');
        this.form.className = 'measurements-form';
        this.form.id = `measurement-form-${crypto.randomUUID()}`;
        const dateLabel = document.createElement('label');
        dateLabel.className = 'measurements-field';
        const dateTitle = document.createElement('span');
        dateTitle.textContent = 'Date';
        const dateInput = document.createElement('input');
        dateInput.type = 'date';
        dateInput.required = true;
        dateLabel.append(dateTitle, dateInput);
        this.form.appendChild(dateLabel);
        this.date = new DateInput(dateInput, {onChange: value => this.changeDate(value)});
        for (const [index, [key, label]] of MEASUREMENTS.entries()) {
            const field = document.createElement('label');
            field.className = 'measurements-field';
            const name = document.createElement('span');
            name.textContent = label;
            const surface = document.createElement('span');
            surface.className = 'text-input text-input-with-suffix';
            const input = document.createElement('input');
            input.type = 'number';
            input.className = 'text-input';
            input.step = 'any';
            input.min = '0';
            input.inputMode = 'decimal';
            input.name = key;
            input.setAttribute('aria-label', `${label} in centimeters`);
            input.addEventListener('input', () => { this.dirty = true; this.status.textContent = ''; });
            const suffix = document.createElement('span');
            suffix.className = 'text-input-suffix';
            suffix.textContent = 'cm';
            suffix.setAttribute('aria-hidden', 'true');
            surface.append(input, suffix);
            field.append(name, surface);
            if (index < 6) this.form.appendChild(field);
            else {
                if (index % 2 === 0) {
                    const pair = document.createElement('div');
                    pair.className = 'measurements-pair';
                    this.form.appendChild(pair);
                }
                this.form.lastElementChild!.appendChild(field);
            }
            this.fields.set(key, input);
        }
        this.status.className = 'measurements-input-status';
        this.status.setAttribute('role', 'alert');
        this.form.appendChild(this.status);
        this.modal.body.appendChild(this.form);
        this.cancel.type = 'button';
        this.cancel.className = 'interactable-button biometrics-secondary-btn';
        this.cancel.textContent = 'Cancel';
        this.cancel.addEventListener('click', () => this.modal.close());
        this.save.type = 'submit';
        this.save.className = 'interactable-button';
        this.save.textContent = 'Save';
        this.save.setAttribute('form', this.form.id);
        this.modal.footer.append(this.cancel, this.save);
        this.modal.element.addEventListener('cancel', event => { if (this.saving) event.preventDefault(); });
        this.button.addEventListener('click', () => this.open());
        this.form.addEventListener('submit', event => { event.preventDefault(); void this.submit(); });
    }

    private open(): void {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        this.date.max = Math.floor(today.getTime() / 1000);
        this.selectedDate = this.date.max;
        this.date.value = this.selectedDate;
        this.loadFields();
        this.modal.open();
        this.date.focus();
    }

    private changeDate(value: number | null): void {
        if (this.dirty && !window.confirm('Discard unsaved measurement changes and change the date?')) {
            this.date.value = this.selectedDate;
            return;
        }
        this.selectedDate = value;
        this.loadFields();
    }

    private loadFields(): void {
        const row = this.rows().find(item => item.DATE === this.selectedDate);
        for (const [key, input] of this.fields) input.value = row?.[key] == null ? '' : String(row[key]);
        this.dirty = false;
        this.status.textContent = '';
    }

    private async submit(): Promise<void> {
        if (this.saving || this.selectedDate === null) return;
        const row = {DATE: this.selectedDate} as BiometricMeasurement;
        let count = 0;
        for (const [key, input] of this.fields) {
            const text = input.value.trim();
            const value = text === '' ? null : Number(text);
            if (input.validity.badInput || (value !== null && (!Number.isFinite(value) || value <= 0))) {
                this.status.textContent = 'Enter positive numbers for measurements, or leave them blank.';
                input.focus();
                return;
            }
            row[key] = value;
            if (value !== null) count++;
        }
        if (!count) {
            this.status.textContent = 'Enter at least one measurement.';
            return;
        }
        this.saving = true;
        this.save.disabled = this.cancel.disabled = true;
        this.date.disabled = true;
        for (const input of this.fields.values()) input.disabled = true;
        this.status.textContent = '';
        try {
            if (!await window.api.saveBiometricMeasurement(row)) throw new Error('Save failed');
            this.refresh(row);
            this.modal.close();
        } catch (error) {
            console.error('Could not save measurements:', error);
            this.status.textContent = 'Could not save measurements. Please try again.';
        } finally {
            this.saving = false;
            this.save.disabled = this.cancel.disabled = false;
            this.date.disabled = false;
            for (const input of this.fields.values()) input.disabled = false;
        }
    }

    enable(): void {
        this.button.disabled = false;
    }

    destroy(): void {
        this.modal.destroy();
        this.button.remove();
    }
}
