Source: https://docs.followupboss.com/reference/people-get

---
updatedAt: 2026-11-10T14:09:05.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people

Search for people.

> 🚧 `Trash` Stage
>
> By default, this endpoint does not return People in the `Trash` stage. Set the `includeTrash` flag to `true` to include people that are in this stage.

> 📘 Available Response Fields
>
> When making a GET request to `/v1/people`, not all available fields are included in the response by default.  Use the `fields` argument to request exactly the fields you need.
>
> You can use "allFields" in `fields` during development while you are unsure of what you need, but as this may return very large responses **it is recommended to update this to specify exactly the fields you need for your production deployments** to minimize the payload.

> 📘 Including Relationships
>
> You do not need to perform separate calls to `/v1/peopleRelationships` to gather those associations. Include "relationships" in the `fields` query parameter to include relationship information.

> 📘 Determining Lead Type
>
> If you are trying to determine the lead type, such as "Buyer" or "Seller", this can be done by looking at the returned tags. If the lead is a "Seller" type, there will be a "Seller" tag initially set when the lead is created, otherwise the lead is a "Buyer".

> 📘 Custom Fields
>
> If the account has custom fields defined, you can also filter on these when searching for a person. You can use the [customFields endpoint](custom-fields-get) to see which custom fields are available in the current account.
>
> When querying for `date` Custom Fields, you can use the following syntax:
>
> `,YYYY-MM-DD` means less than or equal to the date.
>
> `YYYY-MM-DD` means greater than or equal to the date.
>
> `YYYY-MM-DD,YYYY-MM-DD` means date inclusive.

## Other People Response Fields

| Key        | Description                                                                                                                                           |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| createdVia | This value indicates how this person was created. Possible values include "API", "Email Parsing", "Historic Email Parsing", "Import", and "Manually". |

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/people": {
      "get": {
        "summary": "/people",
        "description": "Search for people.",
        "operationId": "people-get",
        "parameters": [
          {
            "name": "id",
            "in": "query",
            "description": "The ID(s) of a person or people. (e.g., \"123,456\")",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "sort",
            "in": "query",
            "description": "The sort order, can be one of the following: `id`, `created`, `updated`, `name`, `firstName`, `lastName`, `price`, `stage`, `lastActivity`, `lastCommunication`, `lastReceivedEmail`, `lastSentEmail`, `lastEmail`, `emailsReceived`, `emailsSent`, `lastIncomingCall`, `lastOutgoingCall`, `lastCall`, `firstCall`, `callsIncoming`, `callsOutgoing`, `callsDuration`, `lastReceivedText`, `lastSentText`, `lastText`, `lastLeadActivity`, `lastEmEventActivity`, `lastIdxVisit`, `textsReceived`, `textsSent`, `propertiesViewed`, `propertiesSaved`, `pagesViewed` or `nextTask`. <br /><br />Custom Fields (e.g. `customClosePrice`) can also be used in sorting.",
            "schema": {
              "type": "string",
              "default": "created"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip, before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "fields",
            "in": "query",
            "description": "Comma separated list of fields to return or use `allFields` to return all fields. (e.g., `firstName,lastName,timeframeId,timeframeUpdated,timeframeStatus,customFieldName`).  Note: All custom fields should be prefixed with `custom` (i.e. customBirthday, customField).   <br><br> Special values include `allCustom` (returns all custom fields) and `allFields` (returns all fields, including custom fields).  <br><br> When using the `fields` parameter to filter the response, the `id` field will be included (even when not specified explicitly).",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "lastActivityAfter",
            "in": "query",
            "description": "Search for last activity after a given time. (e.g., \"2016-11-23 01:02:03\")",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "lastActivityBefore",
            "in": "query",
            "description": "Search for last activity before a given time. (e.g., \"2016-11-23 01:02:03\")",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "name",
            "in": "query",
            "description": "Search for person with a name like what is given. (e.g., If you search for \"drew\", it might return a contact like \"Andrew\".)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "firstName",
            "in": "query",
            "description": "Search for person with a first name like what is given. (e.g., If you search for \"drew\", it might return a contact like \"Andrew\".)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "lastName",
            "in": "query",
            "description": "Search for person with a last name like what is given. (e.g., If you search for \"drew\", it might return a contact like \"Andrew\".)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "email",
            "in": "query",
            "description": "Search for a person by email address.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "phone",
            "in": "query",
            "description": "Search for a person by phone number.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "stage",
            "in": "query",
            "description": "Search for person by stage name. (e.g., \"Lead\" or \"Trash\". See [stages API endpoint](ref:stages-get) for available stages.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "source",
            "in": "query",
            "description": "Search for a person by lead source.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "assignedTo",
            "in": "query",
            "description": "Search for a person by the user that is assigned to them. (e.g., Passing \"William Riker\" would return any person assigned to them.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "assignedUserId",
            "in": "query",
            "description": "Search for people by the assigned user ID.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "assignedPondId",
            "in": "query",
            "description": "Search for a person by the assigned pond id.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "assignedLenderName",
            "in": "query",
            "description": "Search for people by the assigned lender name.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "assignedLenderId",
            "in": "query",
            "description": "Search for people by the assigned lender user ID.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "contacted",
            "in": "query",
            "description": "Search for people by whether or not they have been contacted.",
            "schema": {
              "type": "boolean"
            }
          },
          {
            "name": "priceAbove",
            "in": "query",
            "description": "Search for people who have specified a price above a given value.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "priceBelow",
            "in": "query",
            "description": "Search for people who have specified a price below a given value.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "smartListId",
            "in": "query",
            "description": "Search for people that match a smart list with given ID.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "includeTrash",
            "in": "query",
            "description": "Set whether to include people in the \"trash\" stage. (By default responses from /people will not include any people with a \"trash\" stage.)",
            "schema": {
              "type": "boolean",
              "default": false
            }
          },
          {
            "name": "includeUnclaimed",
            "in": "query",
            "description": "Set to include unclaimed leads offered to the current user.",
            "schema": {
              "type": "boolean",
              "default": false
            }
          },
          {
            "name": "tags",
            "in": "query",
            "description": "Search for people that match one or more tags. (e.g., \"Foo,Bar\" will match contacts with tags that include Foo OR Bar.)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "custom*",
            "in": "query",
            "description": "You can include any of your Custom Fields in the request, these must be prefixed with \"custom\".  For example, if you have a *Closing Date* custom field, the JSON key for that field will be `customClosingDate`.  See [Custom Fields](doc:custom-fields-get) for more about Custom Fields.",
            "schema": {
              "type": "string"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"people\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 35\n  },\n  \"people\": [\n    {\n      \"id\": 10763,\n      \"created\": \"2013-10-31T23:04:30Z\",\n      \"updated\": \"2014-06-27T13:11:23Z\",\n      \"createdVia\": \"API\",\n      \"lastActivity\": \"2014-06-27T13:11:23Z\",\n      \"name\": \"Tom Minch\",\n      \"firstName\": \"Tom\",\n      \"lastName\": \"Minch\",\n      \"stage\": \"Lead\",\n      \"source\": \"MyAwesomeWebsite.com\",\n      \"sourceUrl\": \"\",\n      \"contacted\": 0,\n      \"price\": 500000,\n      \"timeframeId\": 1,\n      \"assignedLenderId\": null,\n      \"assignedLenderName\": null,\n      \"assignedUserId\": 8,\n      \"assignedTo\": \"Agent White\",\n      \"collaborators\": [\n        {\n           \"id\": 8,\n           \"name\": \"Tom Minch\",\n           \"assigned\": true,\n           \"role\": \"Broker\"\n         }\n      ],\n      \"tags\": [ \"Los Angeles\", \"90003\", \"2014 May\" ],\n      \"emails\": [\n        {\n          \"value\": \"tom.minch@example.com\",\n          \"type\": \"home\",\n          \"isPrimary\": 1,\n          \"status\": \"Valid\"\n        }\n      ],\n      \"phones\": [\n        {\n          \"type\": \"home\",\n          \"value\": \"555-555-1234\",\n          \"status\": \"Invalid\"\n        }\n      ],\n      \"addresses\": [\n        {\n          \"type\": \"work\",\n          \"street\": \"322 S Broadway\",\n          \"city\": \"Los Angeles\",\n          \"state\": \"CA\",\n          \"code\": \"90003\",\n          \"country\": \"United States\"\n        }\n      ],\n      \"picture\": {\n        \"small\": \"https://example.com/pictures/89615e1a7fe.jpg\"\n      }\n    }\n    ...\n  ]\n}"
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
