import journal from './meta/_journal.json';
import m0000 from './0000_initial.sql';
import m0001 from './0001_drop_station.sql';
import m0002 from './0002_relative_file_paths.sql';
import m0003 from './0003_remove_screenshot_import.sql';
import m0004 from './0004_remove_m4_remnants.sql';
import m0005 from './0005_remove_reminder_setting.sql';
import m0006 from './0006_remove_deadline_settings.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006
    }
  }
  