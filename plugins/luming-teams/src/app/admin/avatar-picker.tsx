import { useRef, useState } from 'react';
import { avatars, type MemberDraft } from '../../contracts/configuration.ts';
import { Avatar, Button, Dialog, type FocusHandle } from '../ui/index.ts';

type MemberAvatar = MemberDraft['avatar'];

export const avatarNames: Record<MemberAvatar, string> = {
  whale: '蓝鲸',
  chick: '黄鸡',
  owl: '猫头鹰',
  fox: '狐狸',
  frog: '青蛙',
  rabbit: '兔子',
  panda: '熊猫',
  bear: '小熊',
};

interface AvatarPickerProps {
  value: MemberAvatar;
  disabled: boolean;
  onChange: (value: MemberAvatar, trigger: FocusHandle | null) => void;
}

export function AvatarPicker({ value, disabled, onChange }: AvatarPickerProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<FocusHandle>(null);
  const selected = useRef<FocusHandle>(null);

  return (
    <>
      <Button
        ref={trigger}
        className="admin-avatar-trigger"
        label="更换头像"
        icon={<Avatar avatar={value} size="profile" />}
        variant="ghost"
        disabled={disabled}
        onActivate={() => setOpen(true)}
      />
      {open && (
        <Dialog
          open
          title="更换头像"
          initialFocus={() => selected.current?.focus()}
          restoreFocus={() => trigger.current?.focus()}
          onRequestClose={() => setOpen(false)}
        >
          <div role="group" aria-label="成员头像" className="admin-avatar-options">
            {avatars.map((avatar) => (
              <Button
                key={avatar}
                ref={value === avatar ? selected : undefined}
                label={avatarNames[avatar]}
                icon={<Avatar avatar={avatar} />}
                variant="ghost"
                iconOnly
                pressed={value === avatar}
                onActivate={() => {
                  onChange(avatar, trigger.current);
                  setOpen(false);
                }}
              />
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
