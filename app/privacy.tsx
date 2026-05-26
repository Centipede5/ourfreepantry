import {
  LegalBullet,
  LegalInfoPage,
  LegalLink,
  LegalParagraph,
  LegalSection,
} from '../src/components/LegalInfoPage';
import { DATA_SAFETY_DISCLOSURES, LEGAL_LINKS } from '../src/legal/policies';

export default function PrivacyPage() {
  return (
    <LegalInfoPage title="Privacy Policy">
      <LegalSection title="What We Collect">
        <LegalParagraph>
          OurFreePantry helps people find, update, and donate to public food pantry locations.
          To provide those features, the app may collect account details, pantry updates, photos,
          location signals, app interactions, diagnostics, and AI chat prompts or responses.
        </LegalParagraph>
        {DATA_SAFETY_DISCLOSURES.map((item) => (
          <LegalBullet key={item}>{item}</LegalBullet>
        ))}
      </LegalSection>

      <LegalSection title="How We Use Data">
        <LegalBullet>Show nearby pantry locations and directions.</LegalBullet>
        <LegalBullet>Save community pantry photos, stock lists, reports, and account profiles.</LegalBullet>
        <LegalBullet>Moderate user-generated content and AI-generated assistant responses.</LegalBullet>
        <LegalBullet>Maintain security, prevent abuse, improve reliability, and understand app usage.</LegalBullet>
      </LegalSection>

      <LegalSection title="Service Providers">
        <LegalParagraph>
          The app uses Firebase Authentication, Cloud Firestore, Cloud Storage, Firebase Analytics,
          Firebase AI, Firebase App Check, and Resend moderation email. Microsoft Clarity is optional
          and is only initialized when explicitly enabled in the app configuration.
        </LegalParagraph>
      </LegalSection>

      <LegalSection title="Deletion and Support">
        <LegalParagraph>
          Signed-in users can request account deletion from the Account tab. You can also contact support
          for deletion, privacy, or safety requests.
        </LegalParagraph>
        <LegalLink label="Request account deletion" url={LEGAL_LINKS.dataDeletionUrl} />
        <LegalLink label="Contact support" url={`mailto:${LEGAL_LINKS.contactEmail}`} />
      </LegalSection>
    </LegalInfoPage>
  );
}
