/**
 * Canonical GraphQL operations matching `@caido/sdk-client` (`packages/sdk-client/src/transport/latest/documents/*.graphql`).
 */
export const USER_ERROR_FRAGMENTS = /* GraphQL */ `
  fragment UserErrorFull on UserError {
    __typename
    code
  }
  fragment CloudUserErrorFull on CloudUserError {
    ...UserErrorFull
    cloudReason: reason
  }
  fragment NameTakenUserErrorFull on NameTakenUserError {
    ...UserErrorFull
    name
  }
  fragment UnknownIdUserErrorFull on UnknownIdUserError {
    ...UserErrorFull
    id
  }
  fragment PermissionDeniedUserErrorFull on PermissionDeniedUserError {
    ...UserErrorFull
    permissionReason: reason
  }
  fragment ProjectUserErrorFull on ProjectUserError {
    ...UserErrorFull
    projectReason: reason
  }
  fragment InvalidGlobTermsUserErrorFull on InvalidGlobTermsUserError {
    ...UserErrorFull
    terms
  }
  fragment OtherUserErrorFull on OtherUserError {
    ...UserErrorFull
  }
`;
export const VIEWER_QUERY = /* GraphQL */ `
  query Viewer {
    viewer {
      __typename
      ... on CloudUser {
        id
        profile {
          identity {
            email
            name
          }
          subscription {
            plan {
              name
            }
            entitlements {
              name
            }
          }
        }
      }
      ... on GuestUser {
        id
      }
      ... on ScriptUser {
        id
      }
    }
  }
`;
export const PROJECTS_QUERY = /* GraphQL */ `
  query Projects {
    projects {
      id
      name
      path
      status
      temporary
      createdAt
      updatedAt
      version
      size
      readOnly
    }
  }
`;
export const SELECT_PROJECT_MUTATION = /* GraphQL */ `
  ${USER_ERROR_FRAGMENTS}
  mutation SelectProject($id: ID!) {
    selectProject(id: $id) {
      currentProject {
        project {
          id
          name
          path
          status
          temporary
          createdAt
          updatedAt
          version
          size
          readOnly
        }
      }
      error {
        __typename
        ... on ProjectUserError {
          ...ProjectUserErrorFull
        }
        ... on UnknownIdUserError {
          ...UnknownIdUserErrorFull
        }
        ... on OtherUserError {
          ...OtherUserErrorFull
        }
      }
    }
  }
`;
export const SCOPES_QUERY = /* GraphQL */ `
  query Scopes {
    scopes {
      id
      name
      allowlist
      denylist
      indexed
    }
  }
`;
export const SCOPE_QUERY = /* GraphQL */ `
  query Scope($id: ID!) {
    scope(id: $id) {
      id
      name
      allowlist
      denylist
      indexed
    }
  }
`;
export const CREATE_SCOPE_MUTATION = /* GraphQL */ `
  ${USER_ERROR_FRAGMENTS}
  mutation CreateScope($input: CreateScopeInput!) {
    createScope(input: $input) {
      error {
        __typename
        ... on InvalidGlobTermsUserError {
          ...InvalidGlobTermsUserErrorFull
        }
        ... on OtherUserError {
          ...OtherUserErrorFull
        }
      }
      scope {
        id
        name
        allowlist
        denylist
        indexed
      }
    }
  }
`;
export const FILTER_PRESETS_QUERY = /* GraphQL */ `
  query FilterPresets {
    filterPresets {
      id
      name
      alias
      clause {
        __typename
        ... on HTTPQL {
          code
        }
        ... on StreamQL {
          code
        }
      }
    }
  }
`;
export const REQUEST_FRAGMENTS = /* GraphQL */ `
  fragment ResponseFull on Response {
    id
    statusCode
    roundtripTime
    length
    createdAt
    raw @include(if: $includeResponseRaw)
  }

  fragment RequestFull on Request {
    id
    host
    port
    method
    path
    query
    isTls
    metadata {
      id
      color
    }
    createdAt
    raw @include(if: $includeRequestRaw)
    response {
      ...ResponseFull
    }
  }
`;
export const REQUESTS_QUERY = /* GraphQL */ `
  ${REQUEST_FRAGMENTS}
  query Requests(
    $first: Int
    $after: String
    $filter: HTTPQLInput
    $order: RequestResponseOrderInput
    $scopeId: ID
    $includeRequestRaw: Boolean!
    $includeResponseRaw: Boolean!
  ) {
    requests(
      first: $first
      after: $after
      filter: $filter
      order: $order
      scopeId: $scopeId
    ) {
      edges {
        cursor
        node {
          ...RequestFull
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;
export const REQUEST_QUERY = /* GraphQL */ `
  ${REQUEST_FRAGMENTS}
  query Request(
    $id: ID!
    $includeRequestRaw: Boolean!
    $includeResponseRaw: Boolean!
  ) {
    request(id: $id) {
      ...RequestFull
    }
  }
`;
export const FINDING_FRAGMENT = /* GraphQL */ `
  fragment FindingFull on Finding {
    id
    request {
      id
    }
    title
    reporter
    description
    dedupeKey
    host
    path
    hidden
    createdAt
  }
`;
export const FINDINGS_QUERY = /* GraphQL */ `
  ${FINDING_FRAGMENT}
  query Findings(
    $first: Int
    $after: String
    $filter: FilterClauseFindingInput
    $order: FindingOrderInput
  ) {
    findings(
      first: $first
      after: $after
      filter: $filter
      order: $order
    ) {
      edges {
        cursor
        node {
          ...FindingFull
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;
export const FINDING_QUERY = /* GraphQL */ `
  ${FINDING_FRAGMENT}
  query Finding($id: ID!) {
    finding(id: $id) {
      ...FindingFull
    }
  }
`;
export const CREATE_FINDING_MUTATION = /* GraphQL */ `
  ${USER_ERROR_FRAGMENTS}
  ${FINDING_FRAGMENT}
  mutation CreateFinding($requestId: ID!, $input: CreateFindingInput!) {
    createFinding(requestId: $requestId, input: $input) {
      error {
        __typename
        ... on OtherUserError {
          ...OtherUserErrorFull
        }
        ... on UnknownIdUserError {
          ...UnknownIdUserErrorFull
        }
      }
      finding {
        ...FindingFull
      }
    }
  }
`;
//# sourceMappingURL=graphql-documents.js.map