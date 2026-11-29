'use client';

export type ContactField = 'name' | 'email' | 'phone';

interface Props {
  values: Record<ContactField, string>;
  errors: Partial<Record<ContactField, string>>;
  onChange: (field: ContactField, value: string) => void;
}

/**
 * Customer contacts (name, email, phone): the same fields in the order and special
 * order forms. Validation: customerInputSchema (shared). Field IDs are `field-<name>`, errors
 * `error-<name>`, so the form can focus the first invalid field.
 */
export function ContactFields({ values, errors, onChange }: Props) {
  const field = (name: ContactField) => ({
    id: `field-${name}`,
    name,
    value: values[name],
    onChange: (e: { target: { value: string } }) => onChange(name, e.target.value),
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby':
      [errors[name] ? `error-${name}` : '', name === 'phone' ? 'hint-phone' : '']
        .filter(Boolean)
        .join(' ') || undefined,
  });

  const fieldError = (name: ContactField) =>
    errors[name] ? (
      <p className="field-error" id={`error-${name}`}>
        {errors[name]}
      </p>
    ) : null;

  return (
    <>
      <div className="field">
        <label htmlFor="field-name">Vardas</label>
        <input {...field('name')} autoComplete="name" maxLength={100} required />
        {fieldError('name')}
      </div>
      <div className="field">
        <label htmlFor="field-email">El. paštas</label>
        <input
          {...field('email')}
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={200}
          required
        />
        {fieldError('email')}
      </div>
      <div className="field">
        <label htmlFor="field-phone">Telefonas</label>
        <input
          {...field('phone')}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          maxLength={20}
          required
        />
        <p className="hint" id="hint-phone">
          +370 6xx xxxxx
        </p>
        {fieldError('phone')}
      </div>
    </>
  );
}
