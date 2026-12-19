-- Notifications were removed from the app; drop the stored on/off switch.
DELETE FROM `setting` WHERE `key` = 'reminders';
