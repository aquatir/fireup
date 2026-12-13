CREATE TABLE user_documents (
    user_id        UUID PRIMARY KEY,
    schema_version INT NOT NULL,
    revision       BIGINT NOT NULL,
    doc            JSONB NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
