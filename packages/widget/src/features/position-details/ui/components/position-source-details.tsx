import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Avatar, Card, Disclosure, Stack, Text } from "../../../../ui/index";

/**
 * Who the position is held through, on a filled card of its own whose
 * header opens its facts, when it has any.
 */
export const PositionSourceDetails = ({
  children,
  hasDetails,
  headerAccessory,
  logo,
  name,
  stakeType,
}: {
  children?: ReactNode;
  hasDetails: boolean;
  headerAccessory?: ReactNode;
  logo: string | undefined;
  name: string;
  stakeType: string;
}) => {
  const { t } = useTranslation();
  const title = t("position_details.via", { providerName: name, stakeType });
  const avatar = <Avatar src={logo} fallback={name} size="sm" />;

  // Both cards keep the title at the card's inset, as every section of the
  // page does.
  return hasDetails ? (
    <Disclosure
      title={title}
      leading={avatar}
      badges={headerAccessory}
      testId="position-source-details-trigger"
      framed
    >
      {children}
    </Disclosure>
  ) : (
    <Card>
      <Stack direction="row" align="center" gap={8}>
        {avatar}
        <Text weight="medium">{title}</Text>
        {headerAccessory}
      </Stack>
    </Card>
  );
};
