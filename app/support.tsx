import {
  LegalBullet,
  LegalInfoPage,
  LegalLink,
  LegalParagraph,
  LegalSection,
} from '../src/components/LegalInfoPage';
import { LEGAL_LINKS } from '../src/legal/policies';

export default function SupportPage() {
  return (
    <LegalInfoPage title="Support">
      <LegalSection title="Get Help">
        <LegalParagraph>
          Contact OurFreePantry support for account help, privacy requests, pantry corrections,
          content reports, or safety concerns.
        </LegalParagraph>
        <LegalLink label={LEGAL_LINKS.contactEmail} url={`mailto:${LEGAL_LINKS.contactEmail}`} />
      </LegalSection>

      <LegalSection title="Include These Details">
        <LegalBullet>Your account email, if the request is account-related.</LegalBullet>
        <LegalBullet>The pantry name, address, or link for pantry corrections.</LegalBullet>
        <LegalBullet>A short description of the issue and any relevant screenshots.</LegalBullet>
      </LegalSection>

      <LegalSection title="Account Deletion">
        <LegalParagraph>
          Signed-in users can request account deletion in the Account tab. You can also open the deletion
          request page directly.
        </LegalParagraph>
        <LegalLink label="Account deletion request" url={LEGAL_LINKS.dataDeletionUrl} />
      </LegalSection>
    </LegalInfoPage>
  );
}
