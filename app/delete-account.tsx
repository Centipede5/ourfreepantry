import {
  LegalBullet,
  LegalInfoPage,
  LegalLink,
  LegalParagraph,
  LegalSection,
} from '../src/components/LegalInfoPage';
import { LEGAL_LINKS } from '../src/legal/policies';

export default function DeleteAccountPage() {
  return (
    <LegalInfoPage title="Account Deletion">
      <LegalSection title="In-App Request">
        <LegalParagraph>
          The fastest way to request deletion is to sign in, open the Account tab, and choose
          Request account deletion. The app records the request for manual fulfillment.
        </LegalParagraph>
      </LegalSection>

      <LegalSection title="Email Request">
        <LegalParagraph>
          If you cannot sign in, email support from the address associated with your account and ask for
          account deletion.
        </LegalParagraph>
        <LegalLink label={LEGAL_LINKS.contactEmail} url={`mailto:${LEGAL_LINKS.contactEmail}?subject=OurFreePantry%20account%20deletion`} />
      </LegalSection>

      <LegalSection title="What May Be Deleted">
        <LegalBullet>Firebase Authentication account details.</LegalBullet>
        <LegalBullet>Profile information such as name, username, email, and score.</LegalBullet>
        <LegalBullet>User-owned account records covered by the privacy policy.</LegalBullet>
      </LegalSection>

      <LegalSection title="What May Be Retained">
        <LegalParagraph>
          Some public pantry updates, moderation records, security logs, or legally required records may be
          retained when needed to protect the service, preserve community pantry information, or comply with law.
        </LegalParagraph>
      </LegalSection>
    </LegalInfoPage>
  );
}
