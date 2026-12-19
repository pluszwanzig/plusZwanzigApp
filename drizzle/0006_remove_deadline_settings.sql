-- The deadlines are fixed now (one year usable, "expires soon" 30 days before); drop the stored values.
DELETE FROM `setting` WHERE `key` IN ('usableYears', 'soonDays');
