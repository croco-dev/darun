import { gql } from '@apollo/client';
import { getClient } from '@darun/utils-apollo-client/server';

const companyNameQuery = gql`
  query CompanyNameOnAdminDetailPage($id: ID!) {
    adminCompanyDetail(id: $id) {
      company {
        id
        name
      }
    }
  }
`;

const magazineTitleQuery = gql`
  query MagazineTitleOnAdminDetailPage($slug: String!) {
    tempMagazineBySlug(slug: $slug) {
      id
      title
    }
  }
`;

const visualGuideTitleQuery = gql`
  query VisualGuideTitleOnAdminDetailPage($slug: String!) {
    adminVisualGuide(slug: $slug) {
      slug
      title
    }
  }
`;

// Detail headers name the record being edited; a failed lookup falls back to the generic page title.
async function readName(label: string, read: () => Promise<string | null | undefined>) {
  try {
    return (await read())?.trim() || null;
  } catch (error) {
    console.error(`Failed to load the ${label} name for the detail header`, error);
    return null;
  }
}

export function getCompanyName(id: string) {
  return readName('company', async () => {
    const { data } = await getClient().query<{ adminCompanyDetail?: { company: { name: string } } | null }>({
      query: companyNameQuery,
      variables: { id },
    });
    return data?.adminCompanyDetail?.company.name;
  });
}

export function getMagazineTitle(slug: string) {
  return readName('magazine', async () => {
    const { data } = await getClient().query<{ tempMagazineBySlug?: { title: string } | null }>({
      query: magazineTitleQuery,
      variables: { slug },
    });
    return data?.tempMagazineBySlug?.title;
  });
}

export function getVisualGuideTitle(slug: string) {
  return readName('visual guide', async () => {
    const { data } = await getClient().query<{ adminVisualGuide?: { title: string } | null }>({
      query: visualGuideTitleQuery,
      variables: { slug },
    });
    return data?.adminVisualGuide?.title;
  });
}
