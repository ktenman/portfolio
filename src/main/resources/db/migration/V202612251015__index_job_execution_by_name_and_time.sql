CREATE INDEX idx_job_execution_job_name_start_time ON job_execution (job_name, start_time);
DROP INDEX idx_job_execution_job_name;
