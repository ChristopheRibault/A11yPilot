import {
  CAPTION_FIELD_ID,
  IMAGE_FIELD_ID,
  type CriterionScreen,
  type FieldError,
} from '../../../server/services/index.ts';
import { Button, Card, CardGrid, Notice, SecondaryLine } from '../../../ui/index.ts';
import { ErrorSummary, FieldMessage, TextField, errorProps } from './fields.tsx';

// Images de l'auditeur (spec 5.4, §6.4) : formulaire séparé de la saisie, enregistré aussitôt.

export const IMAGES_SECTION_ID = 'images';

interface Props {
  screen: CriterionScreen;
  /** Erreurs et légende du dernier envoi. */
  errors: FieldError[];
  caption: string;
  /** Issue du dernier envoi (ajout, suppression ou refus) ; `null` sinon. */
  notice: { variant: 'success' | 'warning'; text: string } | null;
}

export function CriterionImages({ screen, errors, caption, notice }: Readonly<Props>) {
  return (
    <section id={IMAGES_SECTION_ID} aria-labelledby="images-titre">
      <h2 id="images-titre">Images de l’auditeur</h2>
      {notice !== null && (
        <Notice variant={notice.variant}>
          <p role="status">{notice.text}</p>
        </Notice>
      )}
      {screen.attachments.length === 0 ? (
        <p>Aucune image.</p>
      ) : (
        <CardGrid as="ul">
          {screen.attachments.map((attachment) => (
            <Card as="li" key={attachment.id}>
              <a href={attachment.href}>
                {/* eslint-disable-next-line @next/next/no-img-element -- fichier servi par l'application, sans optimisation d'images */}
                <img src={attachment.href} alt={attachment.alt} />
              </a>
              <p>
                <span aria-hidden="true">{attachment.alt}</span>{' '}
                <SecondaryLine>{attachment.dateLabel}</SecondaryLine>
              </p>
              {screen.editable && (
                <form method="post" action={attachment.deleteHref}>
                  <Button type="submit" variant="danger">
                    {attachment.deleteLabel}
                  </Button>
                </form>
              )}
            </Card>
          ))}
        </CardGrid>
      )}
      {screen.canAddAttachment && (
        <AddImageForm screen={screen} errors={errors} caption={caption} />
      )}
      {screen.editable && !screen.canAddAttachment && <p>10 images au plus par critère.</p>}
    </section>
  );
}

function AddImageForm({ screen, errors, caption }: Readonly<Omit<Props, 'notice'>>) {
  const { error, attributes } = errorProps(errors, IMAGE_FIELD_ID);
  const helpId = `${IMAGE_FIELD_ID}-aide`;
  const describedBy = [helpId, attributes['aria-describedby']].filter(Boolean).join(' ');
  return (
    <>
      {errors.length > 0 && <ErrorSummary errors={errors} />}
      {/* Replié (spec UI.6, §3.7) ; ouvert après un refus, pour corriger. */}
      <details open={errors.length > 0}>
        <summary>Ajouter une image</summary>
        <p>
          L’image est enregistrée dès son ajout, indépendamment de la saisie ci-dessus : enregistrez
          d’abord votre saisie.
        </p>
        <form method="post" action={screen.addAttachmentHref} encType="multipart/form-data">
          <p className="field">
            <label htmlFor={IMAGE_FIELD_ID}>Image (PNG, JPEG ou WebP, 5 Mio au plus)</label>
            <input
              id={IMAGE_FIELD_ID}
              name={IMAGE_FIELD_ID}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-invalid={attributes['aria-invalid']}
              aria-describedby={describedBy}
            />
            <span id={helpId} className="field-hint">
              Les métadonnées de l’image sont conservées.
            </span>
            <FieldMessage fieldId={IMAGE_FIELD_ID} error={error} />
          </p>
          <TextField
            id={CAPTION_FIELD_ID}
            label="Légende (texte de remplacement)"
            value={caption}
            errors={errors}
          />
          <p>
            <Button type="submit">Ajouter l’image</Button>
          </p>
        </form>
      </details>
    </>
  );
}
