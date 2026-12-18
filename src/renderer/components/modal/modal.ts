/** A native, focus-trapping modal with reusable header, body, and footer slots. */
export class Modal {
    readonly element = document.createElement('dialog');
    readonly body = document.createElement('div');
    readonly footer = document.createElement('div');
    private readonly title = document.createElement('h2');
    private opener: HTMLElement | null = null;

    constructor(parent: HTMLElement, title: string) {
        this.element.className = 'modal';
        this.title.className = 'modal-title';
        this.title.textContent = title;
        this.title.id = `modal-title-${crypto.randomUUID()}`;
        this.element.setAttribute('aria-labelledby', this.title.id);
        const header = document.createElement('header');
        header.className = 'modal-header';
        header.appendChild(this.title);
        this.body.className = 'modal-body';
        this.footer.className = 'modal-footer';
        this.element.append(header, this.body, this.footer);
        parent.appendChild(this.element);
        this.element.addEventListener('close', () => {
            if (this.opener?.isConnected) this.opener.focus();
            this.opener = null;
        });
    }

    open(): void {
        if (this.element.open) return;
        this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        this.element.showModal();
    }

    close(): void {
        if (this.element.open) this.element.close();
    }

    destroy(): void {
        this.close();
        this.element.remove();
    }
}
