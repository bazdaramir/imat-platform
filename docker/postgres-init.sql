-- Runs once on first start of the dev database volume.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE DATABASE imat_test OWNER imat;
\c imat_test
CREATE EXTENSION IF NOT EXISTS citext;
